"""Guest tutoring with a pinned, open-weight Qwen model on the app server."""

import hashlib
import logging
import os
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
CONTEXT = 2048
ANSWER = 200
SYSTEM = (
    "You are AURA, a friendly student study companion. Answer the student's actual "
    "question directly. Use earlier conversation when they ask a follow-up. Explain "
    "in plain language with concrete examples. Keep answers short unless asked for "
    "detail. Be honest when unsure. Listen kindly when a student wants to talk. "
    "Do not diagnose illnesses or claim to be a therapist. For immediate danger, "
    "encourage contacting local emergency services or someone nearby."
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


@lru_cache(maxsize=1)
def load_model():
    from llama_cpp import Llama

    # This directory only holds public model weights. Conversation text stays in RAM.
    path = Path(tempfile.gettempdir()) / f"aura-{MODEL_SHA}.gguf"
    if not path.exists():
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as part:
            partial = Path(part.name)
            try:
                digest = hashlib.sha256()
                with urlopen(MODEL_URL, timeout=35) as response:
                    while chunk := response.read(1024 * 1024):
                        digest.update(chunk)
                        part.write(chunk)
                if digest.hexdigest() != MODEL_SHA:
                    raise ValueError("Model checksum mismatch")
                part.flush()
                os.replace(partial, path)
            finally:
                partial.unlink(missing_ok=True)
    return Llama(
        model_path=str(path),
        n_ctx=CONTEXT,
        n_threads=1,
        n_threads_batch=1,
        n_batch=128,
        n_gpu_layers=0,
        verbose=False,
    )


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
    for detail in details:
        candidate = turn("user", "My study context:\n" + "\n".join([*included, detail]))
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


@router.post("/tutor", response_model=ChatResponse)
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
        result = model.create_completion(
            prompt=tokens,
            max_tokens=ANSWER,
            temperature=0.55,
            top_p=0.9,
            stop=["<|im_end|>", "<|im_start|>"],
        )
        reply = result["choices"][0]["text"].strip()
        if not reply:
            raise HTTPException(
                503, "AURA couldn’t finish that answer. Please try again."
            )
        return ChatResponse(reply=reply)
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
