ALGORITHM_VERSION = "match-v1.0-prototype"

CAPABILITY_LABELS = {
    "emergency_24x7": "24x7 emergency department", "icu_bed": "ICU beds", "cath_lab": "Cardiac cath lab",
    "ct_scan": "CT scan", "stroke_unit": "Stroke unit", "neurologist": "Neurologist",
    "neuro_specialist": "Neuro specialist", "operating_theatre": "Operating theatre", "blood_bank": "Blood bank",
    "trauma_unit": "Trauma unit", "ventilator": "Ventilators", "oxygen": "Oxygen supply",
    "burn_unit": "Burn unit", "nicu": "NICU",
}
CAPABILITY_CODES = list(CAPABILITY_LABELS)
CAPABILITY_ALIASES = {"ot": "operating_theatre"}  # Phase 1 code kept as accepted alias

# capability -> dynamic resource code (only where a countable/availability resource exists)
CAPABILITY_TO_RESOURCE = {"icu_bed": "icu_bed", "ventilator": "ventilator", "nicu": "nicu",
                          "operating_theatre": "ot", "blood_bank": "blood_bank", "oxygen": "oxygen"}

RESOURCE_TYPES = [  # code, label, countable
    ("icu_bed", "ICU beds", True), ("ventilator", "Ventilators", True), ("nicu", "NICU beds", True),
    ("ot", "Operating theatres", True), ("emergency_bed", "Emergency beds", True),
    ("blood_bank", "Blood units (listing)", True), ("oxygen", "Oxygen supply", False),
]

# Prototype rules only — NOT medical guidance. Single source of truth: seeded into emergency_categories.
EMERGENCY_CATEGORIES = [
    ("heart_attack", "Heart Attack", ["emergency_24x7", "icu_bed"], ["cath_lab"]),
    ("stroke", "Stroke", ["emergency_24x7", "ct_scan", "icu_bed"], ["stroke_unit", "neurologist", "neuro_specialist"]),
    ("severe_accident", "Severe Accident", ["emergency_24x7", "operating_theatre"],
     ["trauma_unit", "icu_bed", "ventilator", "ct_scan", "blood_bank"]),
    ("breathing_difficulty", "Breathing Difficulty", ["emergency_24x7", "oxygen"], ["icu_bed", "ventilator"]),
    ("severe_bleeding", "Severe Bleeding", ["emergency_24x7", "operating_theatre", "blood_bank"],
     ["icu_bed", "trauma_unit"]),
    ("burns", "Burns", ["emergency_24x7"], ["burn_unit", "icu_bed"]),
    ("pregnancy_emergency", "Pregnancy Emergency", ["emergency_24x7", "operating_theatre"],
     ["nicu", "blood_bank", "icu_bed"]),
    ("other", "Other Emergency", ["emergency_24x7"], []),
]

# preparing = hospital is getting ready (demo). Patient departure is tracked separately on the journey.
REQUEST_TRANSITIONS = {
    "pending": {"accepted", "declined", "cancelled"},
    "accepted": {"preparing", "en_route", "arrived", "completed", "cancelled"},
    "preparing": {"en_route", "arrived", "completed", "cancelled"},
    "en_route": {"arrived", "completed", "cancelled"},
    "arrived": {"completed"},
    "declined": set(), "completed": set(), "cancelled": set(),
}
ACTIVE_STATUSES = {"pending", "accepted", "preparing", "en_route", "arrived"}
STATUS_LABELS = {"pending": "REQUESTED", "accepted": "HOSPITAL_ACCEPTED", "declined": "HOSPITAL_DECLINED",
                 "preparing": "PREPARING", "en_route": "EN_ROUTE", "arrived": "ARRIVED",
                 "completed": "COMPLETED", "cancelled": "CANCELLED"}
