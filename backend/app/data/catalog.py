"""Reference data for the synthetic lot: vehicle models, stores and seasonality.

These numbers are invented for the demo. They are documented in docs/DATA.md.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class VehicleModel:
    make: str
    model: str
    body_type: str
    base_days: float
    base_price: float
    popularity: float

    @property
    def make_model(self) -> str:
        return f"{self.make} {self.model}"


MODELS: tuple[VehicleModel, ...] = (
    VehicleModel("Toyota", "Camry", "sedan", 28, 27000, 0.85),
    VehicleModel("Honda", "Civic", "sedan", 25, 24000, 0.90),
    VehicleModel("Toyota", "RAV4", "suv", 24, 30000, 0.95),
    VehicleModel("Honda", "CR-V", "suv", 26, 31000, 0.90),
    VehicleModel("Ford", "F-150", "truck", 32, 42000, 0.85),
    VehicleModel("Chevrolet", "Silverado", "truck", 36, 41000, 0.75),
    VehicleModel("Jeep", "Wrangler", "suv", 38, 36000, 0.60),
    VehicleModel("Tesla", "Model 3", "sedan", 34, 42000, 0.65),
    VehicleModel("Nissan", "Altima", "sedan", 40, 25000, 0.50),
    VehicleModel("Hyundai", "Tucson", "suv", 33, 28000, 0.70),
    VehicleModel("Ford", "Explorer", "suv", 35, 36000, 0.70),
    VehicleModel("Subaru", "Outback", "wagon", 30, 30000, 0.75),
)

MODELS_BY_NAME = {m.make_model: m for m in MODELS}

STORES: dict[str, str] = {
    "S1": "Downtown",
    "S2": "Airport Road",
    "S3": "Lakeside",
    "S4": "Valley",
}

# How fast each store moves each body type (1.0 = average, lower = faster).
STORE_FACTOR: dict[str, dict[str, float]] = {
    "S1": {"sedan": 0.85, "suv": 1.00, "truck": 1.35, "wagon": 1.00},
    "S2": {"sedan": 1.00, "suv": 1.00, "truck": 1.10, "wagon": 1.05},
    "S3": {"sedan": 1.05, "suv": 0.85, "truck": 1.05, "wagon": 0.90},
    "S4": {"sedan": 1.15, "suv": 1.05, "truck": 0.80, "wagon": 1.10},
}

SEASON_FACTOR: dict[int, float] = {
    1: 1.15,
    2: 1.10,
    3: 0.90,
    4: 0.92,
    5: 0.95,
    6: 1.00,
    7: 1.00,
    8: 1.02,
    9: 1.05,
    10: 1.05,
    11: 1.10,
    12: 1.15,
}

ANGLES: tuple[str, ...] = ("front", "rear", "side", "interior", "dashboard", "trunk")
