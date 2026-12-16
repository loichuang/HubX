from fastapi import APIRouter, Depends

from hubx.models import Task
from hubx.sources import Source, get_source

router = APIRouter()


@router.get("/tasks")
def list_tasks(source: Source = Depends(get_source)) -> list[Task]:
    return source.list_tasks()
