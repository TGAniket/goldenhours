<div align="center">

# 🚑 GoldenHour

### The right hospital. The right resources. Not a second wasted.

**An emergency hospital discovery and coordination platform built to help people find hospitals suited to their emergency, with location-aware recommendations, route visualization, and journey coordination.**

<br/>

![React](https://img.shields.io/badge/React-19-61DAFB?style=flat&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat&logo=fastapi&logoColor=white)
![Python](https://img.shields.io/badge/Python-3776AB?style=flat&logo=python&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat&logo=postgresql&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat&logo=vite&logoColor=white)
![License](https://img.shields.io/badge/Status-Development-orange)

<br/>

[Overview](#-overview) •
[Features](#-features) •
[Architecture](#-architecture) •
[Tech Stack](#-tech-stack) •
[Installation](#-getting-started) •
[Limitations](#-limitations)

</div>

---

## 🩺 Overview

During a medical emergency, finding a nearby hospital isn't always enough. The right hospital may depend on the type of emergency, available medical capabilities, geographical proximity, and the ability to reach the facility.

**GoldenHour** is an emergency-focused hospital discovery and coordination platform that aims to bridge the gap between emergency requirements and hospital suitability.

Instead of treating every hospital as an equally relevant option, GoldenHour uses an emergency-aware matching workflow to evaluate hospitals based on relevant capabilities and geographic factors, helping users make more informed decisions during critical situations.

---

## ✨ Features

### 🏥 Emergency-Aware Hospital Matching
- Emergency-specific hospital recommendations.
- Hospital capability and suitability assessment.
- Location-aware hospital ranking.
- Explainable recommendation results.

### 📍 Location-Based Discovery
- Browser-based location acquisition with user consent.
- Geographical hospital discovery.
- Interactive hospital map.
- Route visualization.

### 🚗 Journey Management
- Create and manage emergency journeys.
- Access journey details and route information.
- Update journey status.
- Change destination or cancel a journey.
- Consent-based location sharing.

### 🏨 Hospital Coordination
- Dedicated hospital staff dashboard.
- Hospital-scoped access control.
- Journey coordination workflows.
- Real-time communication support.

### 🔐 Security
- JWT-based authentication.
- Argon2 password hashing.
- Role-based access control.
- Hospital-scoped authorization.

---

## ⚙️ How It Works

GoldenHour follows an emergency-oriented workflow to help users discover and navigate toward relevant healthcare facilities.

```mermaid
flowchart TD
    A["🚨 Select Emergency"] --> B["📍 Obtain Location"]
    B --> C["🧠 Generate Emergency Profile"]
    C --> D["🏥 Discover Hospitals"]
    D --> E["⚕️ Assess Capabilities"]
    E --> F["📊 Rank Candidates"]
    F --> G["📋 Recommendations"]
    G --> H["🗺️ Route Visualization"]
    H --> I["🚗 Journey Management"]
    I --> J["🤝 Hospital Coordination"]
```

### The Matching Pipeline

| Stage | Description |
|---|---|
| Emergency Profiling | Identifies the user's selected emergency category and relevant requirements. |
| Geographic Discovery | Identifies hospitals within the relevant geographic search area. |
| Capability Assessment | Evaluates candidate hospitals against emergency-specific requirements. |
| Ranking | Prioritizes candidates using suitability and location-related factors. |
| Recommendation | Presents relevant hospital options with supporting information. |
| Routing | Displays route information to help users navigate toward a selected hospital. |
| Coordination | Supports journey-related coordination workflows. |

---

## 🏗️ Architecture

```mermaid
flowchart LR

    U["👤 User"] --> FE["React Frontend"]

    FE --> API["FastAPI Backend"]

    API --> MATCH["Emergency Matching Engine"]
    API --> AUTH["Authentication & RBAC"]
    API --> JOURNEY["Journey Management"]
    API --> WS["WebSocket Communication"]

    MATCH --> DB[("PostgreSQL")]
    JOURNEY --> DB

    API --> ROUTE["Routing Integration"]

    ROUTE --> OSRM["OSRM"]

    FE --> MAP["OpenStreetMap"]
```

### System Components

- **Frontend:** Interactive user experience, hospital discovery, maps, and journey management.
- **Backend:** API layer, application logic, authentication, and coordination workflows.
- **Matching Engine:** Emergency-specific hospital suitability and recommendation logic.
- **Database:** Persistence of application data.
- **Routing Integration:** Route estimation and visualization support.
- **Real-Time Layer:** WebSocket-based communication for supported workflows.

---

## 🛠️ Tech Stack

### Frontend

| Technology | Role |
|---|---|
| React | Component-based UI |
| TypeScript | Type safety |
| Vite | Build tooling |
| Tailwind CSS | Styling |
| React Router | Routing |
| TanStack Query | Server state management |
| React Leaflet | Interactive maps |
| Leaflet | Map visualization |
| Framer Motion | Animations |
| Lucide React | Icons |

### Backend

| Technology | Role |
|---|---|
| Python | Backend language |
| FastAPI | API framework |
| Pydantic | Validation and schemas |
| SQLAlchemy | ORM |
| Alembic | Database migrations |
| HTTPX | HTTP client |
| PyJWT | JWT authentication |
| Argon2 | Password hashing |

### Infrastructure & Integrations

| Technology | Role |
|---|---|
| PostgreSQL | Database |
| OpenStreetMap | Map data |
| OSRM | Route estimation |
| WebSockets | Real-time communication |
| Browser Geolocation API | Location acquisition |

---

## 📂 Project Structure

```text
goldenhours/
│
├── backend/
│   ├── app/
│   ├── migrations/
│   ├── scripts/
│   └── tests/
│
├── frontend/
│   ├── src/
│   ├── public/
│   └── package.json
│
├── docs/
├── qa/
│
├── docker-compose.yml
└── README.md
```

---

## 🚀 Getting Started

### Prerequisites

Make sure you have installed:

- Python 3.10+
- Node.js
- npm
- Git
- PostgreSQL, if required by your configuration

### 1️⃣ Clone the Repository

```bash
git clone https://github.com/TGAniket/goldenhours.git
cd goldenhours
```

### 2️⃣ Backend Setup

Navigate to the backend:

```bash
cd backend
```

Create a virtual environment:

```bash
python -m venv venv
```

Activate it on Windows:

```powershell
.\venv\Scripts\Activate
```

Activate it on macOS/Linux:

```bash
source venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Create your environment configuration:

**Windows:**

```powershell
copy .env.example .env
```

**macOS/Linux:**

```bash
cp .env.example .env
```

Configure the environment variables for your local setup.

Run the database migrations, if configured:

```bash
alembic upgrade head
```

Start the backend:

```bash
uvicorn app.main:app --reload
```

### 3️⃣ Frontend Setup

Open a new terminal:

```bash
cd frontend
```

Install dependencies:

```bash
npm install
```

Create your frontend environment file:

**Windows:**

```powershell
copy .env.example .env.local
```

**macOS/Linux:**

```bash
cp .env.example .env.local
```

Configure the API URL according to your backend.

Start the frontend:

```bash
npm run dev
```

---

## 🔌 Core Functional Modules

| Module | Functionality |
|---|---|
| Hospital Matching | Emergency-aware hospital recommendations |
| Hospital Discovery | Geographic hospital search |
| Route Preview | Route information and visualization |
| Journey Management | Journey creation and management |
| Location Sharing | Consent-based location updates |
| Authentication | Secure user authentication |
| Hospital Dashboard | Hospital-side coordination |
| Real-Time Communication | WebSocket-based communication where supported |

---

## 🔒 Safety & Limitations

GoldenHour is a hospital discovery and coordination platform under development.

- Hospital capability data may not always be independently verified.
- Hospital recommendations do not guarantee admission.
- Real-time bed, doctor, specialist, or resource availability may not be available.
- Route estimates may not account for real-time traffic, road closures, or emergency conditions.
- GoldenHour is not an ambulance dispatch service.
- GoldenHour does not diagnose medical conditions.
- Users should contact local emergency services during emergencies.

**GoldenHour is not a substitute for emergency services, professional medical advice, or direct communication with healthcare providers.**

---

## 🔮 Future Scope

- Verified real-time hospital resource availability.
- Emergency service and ambulance integrations.
- Real-time hospital capacity information.
- Live traffic-aware routing.
- Improved emergency-specific matching algorithms.
- Multilingual support.
- Expanded geographical coverage.
- Enhanced hospital coordination.
- Healthcare ecosystem integrations.

---

## 🤝 Contributing

Contributions, feedback, bug reports, and ideas are welcome.

1. Fork the repository.
2. Create a new branch.
3. Implement your changes.
4. Commit your changes.
5. Open a Pull Request.

---

## 📄 License

Refer to the repository's license file for licensing information.

---

<div align="center">

### 🚑 GoldenHour

**The right hospital. The right resources. Not a second wasted.**

Built with the vision of making emergency hospital discovery more informed, accessible, and coordinated.

</div>
