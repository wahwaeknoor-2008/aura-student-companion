from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, model_validator

Color = Literal["violet", "teal", "amber", "blue", "rose", "lime"]
Kind = Literal["Assignment", "Exam", "Study", "Personal"]
Priority = Literal["High", "Medium", "Low"]


class Course(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=80)
    code: str = Field(min_length=1, max_length=20)
    color: Color


class Task(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=180)
    course: str = Field(max_length=64)
    kind: Kind
    priority: Priority
    due: date
    done: bool


class Habit(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=100)
    icon: Literal["book", "water", "leaf", "walk", "sun"]
    days: list[date] = Field(max_length=3660)


class Session(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    date: date
    minutes: float = Field(gt=0, le=1440)
    task: str = Field(max_length=180)


class CheckIn(BaseModel):
    date: date
    energy: Literal["Low", "Steady", "High"]
    note: str = Field(default="", max_length=800)


class Workspace(BaseModel):
    checkIns: list[CheckIn] = Field(default_factory=list, max_length=3660)
    name: str = Field(min_length=1, max_length=60)
    courseList: list[Course] = Field(max_length=150)
    tasks: list[Task] = Field(max_length=5000)
    habits: list[Habit] = Field(max_length=150)
    sessions: list[Session] = Field(max_length=10000)
    memories: list[str] = Field(max_length=30)
    memoryOn: bool
    focusMinutes: int = Field(ge=1, le=180)
    reducedMotion: bool

    @model_validator(mode="after")
    def check_lists(self):
        for items in (self.courseList, self.tasks, self.habits, self.sessions):
            if len({item.id for item in items}) != len(items):
                raise ValueError("Items must have unique IDs.")
        if any(len(m) > 300 for m in self.memories):
            raise ValueError("Memory exceeds 300 characters.")
        return self


class SaveWorkspace(BaseModel):
    revision: int = Field(ge=0)
    data: Workspace
