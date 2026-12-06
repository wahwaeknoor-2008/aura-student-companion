"""Guest tutoring with a pinned, open-weight Qwen model on the app server."""

import hashlib
import logging
import os
import re
import tempfile
import threading
import time
from collections import OrderedDict
from functools import lru_cache
from pathlib import Path
from urllib.request import urlopen

from fastapi import APIRouter, HTTPException, Request

from .conversation import ChatRequest, ChatResponse

router = APIRouter()
MODEL_SHA = "ac2d97712095a558e31573f62f466a3f9d93990898b0ec79d7c974c1780d524a"
MODEL_URL = (
    "https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/"
    "50968a4468ef4233ed78cd7c3de230dd1d61a56b/Qwen3-0.6B-Q4_K_M.gguf"
)
STUDY_SHA = "b139949c5bd74937ad8ed8c8cf3d9ffb1e99c866c823204dc42c0d91fa181897"
STUDY_URL = (
    "https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/resolve/"
    "d7f544eead698dbd1f15126ef60b45a1e1933222/Qwen3-1.7B-Q4_K_M.gguf"
)
CONTEXT = 3072
ANSWER = 320
SYSTEM = (
    "You are AURA, a study partner. Answer the student's actual question using "
    "the conversation so far. Match the language the student is using. Use plain "
    "language, and give a concrete example when it helps. For a calculation, show "
    "only the essential steps and check the result. For a simple equation, two or three lines usually suffice. For a quiz, ask ONE question, wait "
    "for the student's attempt and then give feedback. If asked to review work, "
    "explain what is correct and identify the first mistake, if any. Ask one "
    "clarifying question when essential details are missing. Never invent course "
    "deadlines, grades or citations. Use only the study details the student shares. "
    "When a student wants to talk, listen before suggesting a plan. Do not diagnose "
    "illness. For immediate danger, encourage local emergency help or someone nearby."
)
model_lock = threading.Lock()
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
        n_batch=96,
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


@router.post("/tutor", response_model=ChatResponse, response_model_exclude_none=True)
def tutor(body: ChatRequest, request: Request):
    if not body.message.strip():
        raise HTTPException(422, "Enter a question for AURA.")
    address = (
        request.headers.get("x-vercel-forwarded-for") if os.getenv("VERCEL") else None
    ) or (request.client.host if request.client else "local")
    limit_requests(address)
    if not model_lock.acquire(timeout=1):
        raise HTTPException(
            429,
            "AURA is answering another question. Try sending yours again in a moment.",
        )
    try:
        model = load_model()
        tokens = prompt_tokens(model, body)
        # For an open-ended quiz, stop when the first question is complete so
        # the model cannot invent the student's attempt or give away the answer.
        question = body.message.lower()
        single_quiz = re.search(
            r"\b(?:quiz me|test me|ask me (?:one |a )?question)\b", question
        ) and not re.search(
            r"multiple.choice|choices|options|list|questions|answers|hints", question
        )
        stops = ["<|im_end|>", "<|im_start|>", "\nStudent:", "\n**Student's answer"]
        if single_quiz:
            stops.extend(["?", "？"])
        result = model.create_completion(
            prompt=tokens,
            max_tokens=ANSWER,
            temperature=0.35,
            top_p=0.9,
            stop=stops,
        )
        reply = result["choices"][0]["text"].strip()
        if single_quiz and reply and reply[-1] not in ".!?？。！":
            reply += "?"
        if not reply:
            raise HTTPException(
                503, "AURA couldn’t finish that answer. Please try again."
            )
        return ChatResponse(
            reply=reply, model=getattr(model, "metadata", {}).get("general.name")
        )
    except HTTPException:
        raise
    except (ImportError, OSError, RuntimeError, ValueError) as error:
        # Avoid logging messages, task titles, or other student context.
        logging.getLogger("aura").warning(
            "Tutor unavailable (%s)", type(error).__name__
        )
        raise HTTPException(
            503, "AURA couldn’t start the study model. Please try again shortly."
        ) from None
    finally:
        model_lock.release()
