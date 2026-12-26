import logging
from datetime import datetime
from typing import List, Optional, Tuple
from sqlalchemy import asc, desc, func, or_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from backend.app.models.evaluation import (
    DailyPracticeCompletionModel,
    EvaluationModel,
    PracticeGoalModel,
    UserSettingsModel,
)

logger = logging.getLogger(__name__)


async def get_evaluations(
    db: AsyncSession,
    search: Optional[str] = None,
    practice_mode: Optional[str] = None,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    sort_by: str = "newest",
    page: int = 1,
    page_size: int = 100,
) -> Tuple[List[EvaluationModel], int]:
    """
    Fetches filtered, sorted, paginated evaluations along with total matching count.
    """
    query = select(EvaluationModel)
    count_query = select(func.count(EvaluationModel.id))

    filters = []
    if practice_mode and practice_mode.lower() not in {"all", ""}:
        filters.append(EvaluationModel.practice_mode == practice_mode.lower())
    if date_from is not None:
        filters.append(EvaluationModel.created_at >= date_from)
    if date_to is not None:
        filters.append(EvaluationModel.created_at <= date_to)
    if search and search.strip():
        like_term = f"%{search.strip()}%"
        filters.append(
            or_(
                EvaluationModel.transcript.ilike(like_term),
                EvaluationModel.topic.ilike(like_term),
                EvaluationModel.prompt_text.ilike(like_term),
                EvaluationModel.prompt_category.ilike(like_term),
                EvaluationModel.summary.ilike(like_term),
            )
        )

    for f in filters:
        query = query.where(f)
        count_query = count_query.where(f)

    sort_map = {
        "newest": desc(EvaluationModel.created_at),
        "oldest": asc(EvaluationModel.created_at),
        "highest_score": desc(EvaluationModel.overall_score),
        "lowest_score": asc(EvaluationModel.overall_score),
        "longest": desc(EvaluationModel.duration_seconds),
        "shortest": asc(EvaluationModel.duration_seconds),
    }
    query = query.order_by(sort_map.get(sort_by, desc(EvaluationModel.created_at)))

    safe_page = max(1, page)
    safe_size = max(1, min(200, page_size))
    offset = (safe_page - 1) * safe_size
    query = query.offset(offset).limit(safe_size)

    total_result = await db.execute(count_query)
    total = int(total_result.scalar() or 0)

    result = await db.execute(query)
    return list(result.scalars().all()), total


async def get_all_evaluations(db: AsyncSession) -> List[EvaluationModel]:
    """Fetches all evaluations ordered oldest-to-newest for trend calculations."""
    query = select(EvaluationModel).order_by(asc(EvaluationModel.created_at))
    result = await db.execute(query)
    return list(result.scalars().all())


async def get_evaluation_by_id(db: AsyncSession, eval_id: str) -> Optional[EvaluationModel]:
    query = select(EvaluationModel).where(EvaluationModel.id == eval_id)
    result = await db.execute(query)
    return result.scalars().first()


async def create_evaluation(db: AsyncSession, evaluation: EvaluationModel) -> EvaluationModel:
    db.add(evaluation)
    await db.flush()
    return evaluation


async def delete_evaluation(db: AsyncSession, eval_id: str) -> Optional[EvaluationModel]:
    """Deletes an evaluation row and returns the removed model so caller can delete associated audio."""
    db_item = await get_evaluation_by_id(db, eval_id)
    if not db_item:
        return None
    await db.delete(db_item)
    await db.flush()
    return db_item


async def get_or_create_settings(db: AsyncSession) -> UserSettingsModel:
    query = select(UserSettingsModel).where(UserSettingsModel.id == "default")
    result = await db.execute(query)
    row = result.scalars().first()
    if row is None:
        row = UserSettingsModel(id="default")
        db.add(row)
        await db.flush()
    return row


async def list_goals(db: AsyncSession) -> List[PracticeGoalModel]:
    query = select(PracticeGoalModel).order_by(desc(PracticeGoalModel.created_at))
    result = await db.execute(query)
    return list(result.scalars().all())


async def get_goal_by_id(db: AsyncSession, goal_id: str) -> Optional[PracticeGoalModel]:
    query = select(PracticeGoalModel).where(PracticeGoalModel.id == goal_id)
    result = await db.execute(query)
    return result.scalars().first()


async def create_goal(db: AsyncSession, goal: PracticeGoalModel) -> PracticeGoalModel:
    db.add(goal)
    await db.flush()
    return goal


async def delete_goal(db: AsyncSession, goal_id: str) -> bool:
    item = await get_goal_by_id(db, goal_id)
    if not item:
        return False
    await db.delete(item)
    await db.flush()
    return True


async def create_daily_completion(
    db: AsyncSession, completion: DailyPracticeCompletionModel
) -> DailyPracticeCompletionModel:
    db.add(completion)
    await db.flush()
    return completion


async def list_daily_completions(
    db: AsyncSession, limit: int = 60
) -> List[DailyPracticeCompletionModel]:
    query = (
        select(DailyPracticeCompletionModel)
        .order_by(desc(DailyPracticeCompletionModel.created_at))
        .limit(limit)
    )
    result = await db.execute(query)
    return list(result.scalars().all())
