from datetime import date

from fastapi import APIRouter, Body, Depends, HTTPException

from hubx.deadlines import read_deadlines, set_deadline
from hubx.models import Task
from hubx.sources import Source, get_source

router = APIRouter()


def _with_deadline(task: Task, deadlines: dict[str, date]) -> Task:
    """The task as the source gave it, plus its deadline from the local database."""
    # .get() gives None for a task that has no deadline.
    return task.model_copy(update={"deadline": deadlines.get(task.id)})


@router.get("/tasks")
def list_tasks(source: Source = Depends(get_source)) -> list[Task]:
    # One read of the database for the whole list, not one per task.
    deadlines = read_deadlines()
    return [_with_deadline(task, deadlines) for task in source.list_tasks()]


@router.patch("/tasks/{task_id}")
def set_task_completed(
    task_id: str,
    # The body is {"completed": true} or {"completed": false}.
    completed: bool = Body(embed=True),
    source: Source = Depends(get_source),
) -> Task:
    try:
        task = source.set_task_completed(task_id, completed)
    except LookupError:
        # An unknown id is the caller's mistake, not a server failure.
        raise HTTPException(status_code=404, detail=f"No task with id {task_id!r}")
    # The source knows nothing of deadlines: without this, the answer would say None.
    return _with_deadline(task, read_deadlines())


@router.put("/tasks/{task_id}/deadline")
def change_deadline(
    task_id: str,
    # The body is {"deadline": "2027-01-05"}, or {"deadline": null} to remove it.
    deadline: date | None = Body(embed=True),
    source: Source = Depends(get_source),
) -> Task:
    # Only a task that exists in the source gets a deadline, so no deadline is
    # ever saved for a mistyped id. Reminders itself is only read, never written.
    task = next((t for t in source.list_tasks() if t.id == task_id), None)
    if task is None:
        raise HTTPException(status_code=404, detail=f"No task with id {task_id!r}")
    set_deadline(task_id, deadline)
    return task.model_copy(update={"deadline": deadline})
