from fastapi import FastAPI, HTTPException, APIRouter
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, StrictBool, NaiveDatetime
from pathlib import Path
import pandas as pd

from ai_engine.engine import analyze_energy


# Create FastAPI application
app = FastAPI(
    title="SmartEGrid AI Engine",
    description=(
        "AI-powered energy monitoring, anomaly detection, "
        "wastage detection and energy optimization."
    ),
    version="1.0.0"
)


# Allow local frontend communication
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:3000"
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"]
)


# Create reusable AI router
router = APIRouter(
    prefix="/api/ai",
    tags=["AI Engine"]
)


# Define individual energy reading
class EnergyReading(BaseModel):

    timestamp: NaiveDatetime

    energy_kwh: float = Field(
        ge=0,
        allow_inf_nan=False
    )

    occupied: StrictBool

    temperature: float | None = Field(
        default=None,
        allow_inf_nan=False
    )


# Define incoming analysis request
class EnergyRequest(BaseModel):

    readings: list[EnergyReading] = Field(
        min_length=1,
        max_length=10000
    )

    flexible_load: float = Field(
        default=1.0,
        gt=0,
        allow_inf_nan=False
    )


# Health check endpoint
@app.get("/", tags=["System"])
def home():

    return {
        "status": "online",
        "service": "SmartEGrid AI Engine",
        "version": "1.0.0"
    }


# Demonstration endpoint
@router.get("/demo")
def demo_analysis():

    dataset_path = (
        Path(__file__).resolve().parent
        / "data"
        / "energy_data.csv"
    )

    if not dataset_path.is_file():

        raise HTTPException(
            status_code=404,
            detail="Demo dataset not found."
        )

    try:

        df = pd.read_csv(dataset_path)

        analysis = analyze_energy(
            df,
            flexible_load=1.0
        )

        return analysis

    except ValueError as error:

        raise HTTPException(
            status_code=422,
            detail=str(error)
        )


# Analyse incoming energy data
@router.post("/analyze")
def analyze(request: EnergyRequest):

    try:

        # Convert incoming readings into dictionaries
        energy_data = [
            reading.model_dump()
            for reading in request.readings
        ]

        # Execute AI engine
        analysis = analyze_energy(
            energy_data,
            flexible_load=request.flexible_load
        )

        return analysis

    except ValueError as error:

        raise HTTPException(
            status_code=422,
            detail=str(error)
        )


# Register AI endpoints
app.include_router(router)