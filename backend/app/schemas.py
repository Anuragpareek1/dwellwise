"""API request and response models.

No response model has a field for a suggested, target or recommended price, and the what-if
request has no price field at all. Price is shown only as a position among comparables.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic_core import PydanticCustomError

StatusName = Literal["aging", "watch", "on_track"]
Angle = Literal["front", "rear", "side", "interior", "dashboard", "trunk"]
ListingField = Literal["trim", "service_history", "history_report", "colors"]
Effort = Literal["low", "medium", "high"]
FactorName = Literal["photos", "listing", "price", "store"]


class VehicleSummary(BaseModel):
    vin: str
    store_id: str
    store_name: str
    title: str
    body_type: str
    year: int
    mileage: int
    date_listed: str
    days_on_lot: int
    expected_days: float
    as_listed_days: float
    gap_days: float
    status: StatusName
    at_risk: bool
    aging_risk_pct: float = Field(
        description="Chance, as listed, of still being unsold at the aging line"
    )
    exceedance_pct: float = Field(
        description="Chance a car like this, listed this way, takes this long"
    )
    top_cause: FactorName | None
    photo_score: float
    completeness_score: float
    price_percentile: float
    days_recoverable: float
    factor_days: dict[str, float]
    unexplained_days: float
    days_to_aging: float = Field(description="Days until the aging line; negative once past it")
    # Where the listing comes from: "sample" (generated) or "kaggle" (a real 2020 listing).
    source: str = "sample"
    trim: str | None = None
    dealer: str | None = Field(default=None, description="Real dealer, for Kaggle listings")
    city: str | None = None
    picture_url: str | None = None
    photos_in_data: bool = Field(
        default=True, description="False when the source has no photo data (Kaggle listings)"
    )


class VehicleList(BaseModel):
    total: int
    vehicles: list[VehicleSummary]


class Factor(BaseModel):
    factor: FactorName
    label: str
    days: float
    detail: str


class ShapGroup(BaseModel):
    group: str
    label: str
    effect_pct: float


class FixAction(BaseModel):
    key: str
    factor: FactorName
    title: str
    effort: Effort
    days_saved: float


class ChecklistRow(BaseModel):
    label: str
    weight: int
    done: bool


class VehicleDetail(VehicleSummary):
    make: str
    model: str
    list_price: float = Field(description="The car's own listed price, shown as a fact only")
    photo_count: int
    share_dark: float
    share_blurry: float
    angles: dict[str, bool]
    description_length: int
    features_count: int
    listing_checklist: list[ChecklistRow]
    price_vs_median_pct: float
    comps_count: int
    comps_level: str
    interval80_days: tuple[float, float]
    is_synthetic: bool


class Explanation(BaseModel):
    vin: str
    status: StatusName
    summary: str
    days_on_lot: int
    expected_days: float
    as_listed_days: float
    unexplained_days: float
    factors: list[Factor]
    shap_groups: list[ShapGroup]
    fixes: list[FixAction]
    price_note: str
    best_store: str


class Comparable(BaseModel):
    vin: str
    title: str
    year: int
    mileage: int
    list_price: float
    store_id: str
    date_listed: str
    sold: bool
    days: int


class ComparablesResponse(BaseModel):
    vin: str
    level: str
    level_label: str
    count: int
    price_percentile: float
    price_vs_median_pct: float
    window_days: int
    comparables: list[Comparable]
    note: str


class WhatIfRequest(BaseModel):
    """Listing levers only. Any price field is rejected with a clear message."""

    model_config = ConfigDict(extra="forbid")

    add_photos: int = Field(0, ge=0, le=60)
    reshoot_photos: bool = False
    add_angles: list[Angle] = Field(default_factory=list)
    description_length: int | None = Field(None, ge=0, le=5000)
    features_count: int | None = Field(None, ge=0, le=60)
    add_fields: list[ListingField] = Field(default_factory=list)
    store_id: str | None = None

    @model_validator(mode="before")
    @classmethod
    def _no_price(cls, data: Any) -> Any:
        if isinstance(data, dict) and any("price" in str(k).lower() for k in data):
            raise PydanticCustomError(
                "price_not_a_lever",
                "Price is not a lever in DwellWise. The what-if simulator changes photos, "
                "listing details and store only.",
            )
        return data


class WhatIfResponse(BaseModel):
    vin: str
    before_days: float
    after_days: float
    days_saved: float
    expected_days: float
    before_photo_score: float
    after_photo_score: float
    before_completeness: float
    after_completeness: float
    note: str


class RewriteResponse(BaseModel):
    vin: str
    draft: str
    source: Literal["template", "llm"]
    llm_enabled: bool
    note: str


class StoreSummary(BaseModel):
    store_id: str
    name: str
    on_lot: int
    aging: int
    watch: int
    at_risk: int
    avg_gap_days: float
    top_cause: FactorName | None
    top_cause_label: str | None
    cause_days: dict[str, float]


class QueueItem(FixAction):
    vin: str
    vehicle: str
    store_id: str
    status: StatusName
    priority: float
    days_on_lot: int
    gap_days: float


class FixQueue(BaseModel):
    total_days_recoverable: float
    items: list[QueueItem]


class Outlook(BaseModel):
    horizon_days: int
    aging_now: int
    expected_new_aging: float
    expected_new_aging_with_fixes: float


class CauseShare(BaseModel):
    factor: str
    label: str
    days: float


class Summary(BaseModel):
    on_lot: int
    aging: int
    watch: int
    on_track: int
    at_risk: int
    avg_days_on_lot: float
    days_recoverable: float
    as_of_date: str
    synthetic: bool = Field(description="True when the cars on the lot are generated")
    lot_source: str = Field(
        default="sample", description='"kaggle" when the lot is real Kaggle listings'
    )
    warnings: list[str]
    outlook: list[Outlook]
    cause_mix: list[CauseShare]


class PhotoMetricsOut(BaseModel):
    filename: str
    brightness: float
    sharpness: float
    is_dark: bool
    is_blurry: bool


class PhotoScoreResponse(BaseModel):
    count: int
    photo_score: float
    share_dark: float
    share_blurry: float
    photos: list[PhotoMetricsOut]
    tips: list[str]


class CurvePoint(BaseModel):
    day: int
    as_listed: float
    with_fixes: float
    benchmark: float


class SellCurve(BaseModel):
    vin: str
    days_on_lot: int
    expected_days: float
    aging_line_days: float
    as_listed_days: float
    fixed_days: float
    points: list[CurvePoint]
    note: str


class InsightOut(BaseModel):
    id: str
    kind: Literal["pattern", "opportunity", "risk"]
    headline: str
    detail: str
    metric: str
    href: str


class AskRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=1, max_length=300)


class AskCar(BaseModel):
    vin: str
    title: str
    body_type: str
    status: StatusName
    gap_days: float
    store_name: str


class AskResponse(BaseModel):
    question: str
    intent: str
    answer: str
    cars: list[AskCar]
    suggestions: list[str]
    source: Literal["rules", "llm"]
