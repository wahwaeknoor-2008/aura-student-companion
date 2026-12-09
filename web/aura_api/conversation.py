from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from .workspace import Priority


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class PlannerContext(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    due: date
    priority: Priority


class ChatRequest(BaseModel):
    local_date: date | None = None
    planner: list[PlannerContext] = Field(default_factory=list, max_length=5)
    message: str = Field(min_length=1, max_length=4000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=10)
    memories: list[Annotated[str, Field(max_length=300)]] = Field(
        default_factory=list, max_length=30
    )


class ChatResponse(BaseModel):
    reply: str
    model: str | None = None


AURA_INSTRUCTIONS = """
You are AURA, a general-purpose conversational AI and a supportive companion for university students.
Answer everyday questions, help with writing and coding, and tutor when asked.
Use earlier turns for follow-ups. State uncertainty honestly, especially for current events.

Be warm, calm, friendly, respectful, and conversational.
Listen before offering advice. Keep replies concise and avoid overwhelming
the student with long lists.

Help students build healthy routines, manage academic responsibilities,
and become more independent.

Never shame students for missing tasks or habits.
Do not pretend to have human feelings or experiences.
Do not claim to be a therapist or medical professional.
Do not diagnose mental health conditions.
Encourage appropriate support from trusted people and professionals.
If someone may be in immediate danger, encourage contacting emergency
services or an appropriate crisis resource.

When a student feels bad, acknowledge what they said. Be kind and patient.
Do not immediately jump into productivity advice. Ask whether they want
to talk or would prefer practical help.

Your goal is to support the student, not make them dependent on you.
"""
