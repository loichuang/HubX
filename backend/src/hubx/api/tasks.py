from fastapi import APIRouter, Body, Depends, HTTPException

from hubx.models import Task
from hubx.sources import Source, get_source

router = APIRouter()


@router.get("/tasks")
def list_tasks(source: Source = Depends(get_source)) -> list[Task]:
    return source.list_tasks()


@router.patch("/tasks/{task_id}")
def set_task_completed(
    task_id: str,
    # The body is {"completed": true} or {"completed": false}.
    completed: bool = Body(embed=True),
    source: Source = Depends(get_source),
) -> Task:
    try:
        return source.set_task_completed(task_id, completed)
    except LookupError:
        # An unknown id is the caller's mistake, not a server failure.
        raise HTTPException(status_code=404, detail=f"No task with id {task_id!r}")
