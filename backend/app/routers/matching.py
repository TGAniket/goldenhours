from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..db import get_db
from ..models import RecommendationSnapshot, User
from ..schemas_matching import MatchingResponse, RecommendationIn
from ..security import current_user
from ..services.matching import UnknownCategory, recommend
from ..services.routing import RoutingService, get_routing_service

router = APIRouter(prefix="/matching", tags=["matching"])


@router.post("/recommendations", response_model=MatchingResponse)
def recommendations(body: RecommendationIn, db: Session = Depends(get_db), user: User = Depends(current_user),
                    routing: RoutingService = Depends(get_routing_service)):
    try:
        res = recommend(db, routing, body.latitude, body.longitude, body.category_code)
    except UnknownCategory:
        raise HTTPException(422, "Unknown emergency category")
    db.add(RecommendationSnapshot(id=res.recommendation_id, user_id=user.id, category_code=body.category_code,
                                  latitude=body.latitude, longitude=body.longitude,
                                  algorithm_version=res.algorithm_version, payload=res.model_dump(mode="json")))
    db.commit()
    return res
