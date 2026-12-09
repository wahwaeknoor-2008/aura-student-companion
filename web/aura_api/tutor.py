"""Conversational AI with a pinned, open-weight Qwen model on the app server."""

import asyncio
import hashlib
import json
import logging
import os
import re
import tempfile
import threading
import time
from collections import OrderedDict
from functools import lru_cache
from http.client import HTTPException as HTTPProtocolError
from pathlib import Path
from urllib.request import urlopen

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse

from .conversation import ChatRequest, ChatResponse

router = APIRouter()
MODEL_SHA = "ac2d97712095a558e31573f62f466a3f9d93990898b0ec79d7c974c1780d524a"
MODEL_URL = (
    "https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/"
    "50968a4468ef4233ed78cd7c3de230dd1d61a56b/Qwen3-0.6B-Q4_K_M.gguf"
)
STUDY_SHA = "b6afc9f02da55f66c086ac00bc4483b7bb89bbfad87fc93602d359151362bf2d"
STUDY_URL = (
    "https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/resolve/"
    "d7f544eead698dbd1f15126ef60b45a1e1933222/Qwen3-1.7B-Q3_K_S.gguf"
)
CONTEXT = 3072
ANSWER = 320
SYSTEM = (
    "You are AURA, a helpful general-purpose AI assistant. Answer the user's actual "
    "question directly, in their language. Use earlier turns for follow-ups. Help "
    "with everyday questions, creative work, code, and studying. Keep simple answers "
    "brief. For math, check the result. For quizzes, ask one question and wait. "
    "If facts are uncertain or need live information, say so. Never invent sources "
    "or personal details. For emotional support, listen and do not diagnose."
)
model_lock = threading.Lock()
chat_slots = threading.BoundedSemaphore(4)
traffic_lock = threading.Lock()
traffic = OrderedDict()


def limit_requests(address):
    now = int(time.monotonic()) // 60
    with traffic_lock:
        window, count = traffic.get(address, (now, 0))
        if window != now:
            count = 0
        if count >= 10:
            raise HTTPException(
                429, "Please wait a minute before sending another message."
            )
        traffic[address] = (now, count + 1)
        traffic.move_to_end(address)
        if len(traffic) > 4096:
            traffic.popitem(last=False)


def download_weights(url, checksum, target):
    digest = hashlib.sha256()
    with urlopen(url, timeout=35) as response:
        while chunk := response.read(1024 * 1024):
            digest.update(chunk)
            target.write(chunk)
    if digest.hexdigest() != checksum:
        raise ValueError("Model checksum mismatch")
    target.flush()


def open_model(path):
    from llama_cpp import Llama

    return Llama(
        model_path=str(path),
        n_ctx=CONTEXT,
        n_threads=1,
        n_threads_batch=1,
        n_batch=32,
        n_gpu_layers=0,
        verbose=False,
    )


def cached_weights(url, checksum):
    path = Path(tempfile.gettempdir()) / f"aura-{checksum}.gguf"
    if not path.exists():
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as part:
            partial = Path(part.name)
            try:
                download_weights(url, checksum, part)
                os.replace(partial, path)
            finally:
                partial.unlink(missing_ok=True)
    return path


@lru_cache(maxsize=1)
def load_model():
    if not os.getenv("VERCEL"):
        return open_model(cached_weights(STUDY_URL, STUDY_SHA))
    try:
        # The larger weights fit the function's RAM but exceed its writable disk.
        # llama.cpp retains its mapping once it has opened this anonymous file.
        with os.fdopen(os.memfd_create("aura-study-weights"), "wb") as weights:
            download_weights(STUDY_URL, STUDY_SHA, weights)
            return open_model(f"/proc/self/fd/{weights.fileno()}")
    except (AttributeError, OSError, RuntimeError, ValueError) as error:
        logging.getLogger("aura").warning(
            "Using compact tutor (%s)", type(error).__name__
        )
    return open_model(cached_weights(MODEL_URL, MODEL_SHA))


def prompt_tokens(model, request):
    # Encode role markers separately so pasted text cannot introduce a model role.
    def turn(role, content):
        return (
            model.tokenize(
                f"<|im_start|>{role}\n".encode(), add_bos=False, special=True
            )
            + model.tokenize(content.encode(), add_bos=False, special=False)
            + model.tokenize(b"<|im_end|>\n", add_bos=False, special=True)
        )

    system = turn("system", SYSTEM)
    current = turn("user", request.message.strip())
    assistant = model.tokenize(
        b"<|im_start|>assistant\n<think>\n\n</think>\n\n", add_bos=False, special=True
    )
    remaining = CONTEXT - ANSWER - len(system) - len(current) - len(assistant) - 2
    if remaining < 0:
        raise HTTPException(
            422, "Split your message into two shorter questions so AURA can read it."
        )
    context = []
    details = [
        f"Task: {task.title} (due {task.due}, {task.priority} priority)"
        for task in request.planner
    ] + [f"Study preference: {pref}" for pref in request.memories]
    included = []
    context_title = (
        "My study context"
        + (f" on {request.local_date}" if request.local_date else "")
        + ":\n"
    )
    for detail in details:
        candidate = turn("user", context_title + "\n".join([*included, detail]))
        if len(candidate) > remaining // 2:
            continue
        included.append(detail)
        context = candidate
    remaining -= len(context)
    history = []
    for item in reversed(request.history):
        tokens = turn(item.role, item.content)
        if len(tokens) > remaining:
            break
        history.insert(0, tokens)
        remaining -= len(tokens)
    return (
        system
        + context
        + [token for message in history for token in message]
        + current
        + assistant
    )


def generation_events(body, cancelled):
    # A llama context can answer one request at a time. Waiting here avoids
    # discarding a second visitor's question while the first is finishing.
    deadline = time.monotonic() + 75
    owns_model = model_lock.acquire(blocking=False)
    try:
        if not owns_model:
            yield {"type": "status", "stage": "waiting"}
        while not owns_model:
            if cancelled.is_set():
                return
            if time.monotonic() >= deadline:
                raise HTTPException(
                    429, "AURA is still busy. Please retry your message."
                )
            owns_model = model_lock.acquire(timeout=0.25)
        if cancelled.is_set():
            return
        yield {"type": "status", "stage": "starting"}
        model = load_model()
        if cancelled.is_set():
            return
        yield {"type": "status", "stage": "preparing"}
        tokens = prompt_tokens(model, body)
        question = body.message.lower()
        single_quiz = re.search(
            r"\b(?:quiz me|test me|ask me (?:one |a )?question)\b", question
        ) and not re.search(
            r"multiple.choice|choices|options|list|questions|answers|hints", question
        )
        stops = ["<|im_end|>", "<|im_start|>", "\nStudent:", "\n**Student's answer"]
        if single_quiz:
            stops.extend(["?", "？"])
        chunks = model.create_completion(
            prompt=tokens,
            max_tokens=ANSWER,
            temperature=0.35,
            top_p=0.9,
            stop=stops,
            stream=True,
        )
        parts = []
        try:
            for chunk in chunks:
                if cancelled.is_set():
                    return
                text = chunk["choices"][0]["text"]
                if text:
                    parts.append(text)
                    yield {"type": "delta", "text": text}
        finally:
            close = getattr(chunks, "close", None)
            if close:
                close()
        reply = "".join(parts).strip()
        if not reply:
            raise HTTPException(
                503, "AURA couldn’t finish that answer. Please retry your message."
            )
        if single_quiz and reply[-1] not in ".!?？。！":
            reply += "?"
        yield {
            "type": "done",
            "reply": reply,
            "model": getattr(model, "metadata", {}).get("general.name"),
        }
    finally:
        if owns_model:
            model_lock.release()


def safe_events(body, cancelled):
    if not chat_slots.acquire(blocking=False):
        yield {
            "type": "error",
            "status": 429,
            "detail": "The chat queue is full. Please retry in a moment.",
        }
        return
    try:
        yield from generation_events(body, cancelled)
    except HTTPException as error:
        yield {"type": "error", "status": error.status_code, "detail": error.detail}
    except (
        ImportError,
        OSError,
        HTTPProtocolError,
        RuntimeError,
        ValueError,
        MemoryError,
    ) as error:
        # Questions, personal context and prompts do not belong in application logs.
        logging.getLogger("aura").warning(
            "Chat model failed (%s)", type(error).__name__
        )
        yield {
            "type": "error",
            "status": 503,
            "detail": "The chat model is unavailable. Please retry your message.",
        }
    finally:
        chat_slots.release()


async def event_stream(body):
    loop = asyncio.get_running_loop()
    events = asyncio.Queue()
    cancelled = threading.Event()

    def produce():
        try:
            for event in safe_events(body, cancelled):
                if cancelled.is_set():
                    break
                loop.call_soon_threadsafe(events.put_nowait, event)
        finally:
            if not cancelled.is_set():
                loop.call_soon_threadsafe(events.put_nowait, None)

    # Keep one worker with the model for the entire turn and release the model
    # when the browser disconnects. Only the short token events cross threads.
    loop.run_in_executor(None, produce)
    try:
        while (event := await events.get()) is not None:
            yield json.dumps(event, ensure_ascii=False) + "\n"
    finally:
        cancelled.set()


@router.post("/tutor", response_model=ChatResponse, response_model_exclude_none=True)
def tutor(body: ChatRequest, request: Request):
    if not body.message.strip():
        raise HTTPException(422, "Enter a question for AURA.")
    address = (
        request.headers.get("x-vercel-forwarded-for") if os.getenv("VERCEL") else None
    ) or (request.client.host if request.client else "local")
    limit_requests(address)
    if "application/x-ndjson" in request.headers.get("accept", ""):
        return StreamingResponse(
            event_stream(body),
            media_type="application/x-ndjson",
            headers={
                "Cache-Control": "private, no-store, no-transform",
                "X-Accel-Buffering": "no",
                "Vary": "Accept",
            },
        )
    for event in safe_events(body, threading.Event()):
        if event["type"] == "error":
            raise HTTPException(event["status"], event["detail"])
        if event["type"] == "done":
            return ChatResponse(reply=event["reply"], model=event["model"])
    raise HTTPException(503, "The reply was interrupted. Please retry your message.")
