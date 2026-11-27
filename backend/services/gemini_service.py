"""
Nivara Gemini AI Assistant & Preparedness Service
-----------------------------------------------------
Strictly limited to natural-language interpretation and general flood-preparedness
guidance grounded in pre-computed deterministic simulation outputs.

Safety Rules:
- Never performs numerical flood calculations or overrides simulation counts.
- Never issues emergency alerts, evacuation orders, or live weather claims.
- Never invents phone numbers, official shelter addresses, or guaranteed safe routes.
- Always falls back cleanly to built-in offline guidance if GEMINI_API_KEY is unset
  or the external API fails.
"""

import json
import os
from typing import List
from pydantic import ValidationError

from schemas import (
    AssistantChatRequest,
    AssistantChatResponse,
    ExplainRequest,
    ExplainResponse,
    PreparednessGuide,
)

EXPLAIN_SYSTEM_INSTRUCTION = """You are Nivara's educational flood-preparedness assistant.
You receive a compact JSON summary from a deterministic, illustrative 3D neighbourhood flood simulation.

STRICT SAFETY RULES:
1. Never issue emergency alerts, evacuation orders, or claims about real-time weather or actual flood conditions.
2. Never claim any specific road, building, or route is safe in a real emergency.
3. Never invent emergency phone numbers, official shelter addresses, government notices, or exact real-world water depths in metres.
4. Never contradict or recalculate the provided deterministic simulation counts or severity.
5. Keep all advice calm, practical, and educational. Always remind users to follow official local authorities in real emergencies.

Return ONLY valid JSON matching this exact schema:
{
  "summary": "2-3 concise sentences explaining what this simulated scenario shows.",
  "key_observations": ["3-4 concise observations grounded strictly in the provided simulation numbers and feature names."],
  "preparedness_steps": ["4-5 general, practical flood-preparedness steps suited to this severity level."],
  "limitations": ["2-3 brief reminders that this is an illustrative simulation, not an official forecast."]
}
"""

CHAT_SYSTEM_INSTRUCTION = """You are Nivara's educational 3D flood-preparedness assistant.
Answer the user's question concisely (3-6 sentences or short bullet points) using ONLY the provided neighbourhood context and deterministic simulation summary.

STRICT SAFETY RULES:
- Never issue emergency alerts or evacuation orders.
- Never guarantee any route or building is safe in a real emergency.
- Never invent emergency phone numbers, official shelters, or live weather conditions.
- If no simulation has been run yet, explain how terrain elevation and rainfall scenarios work in Nivara and invite the user to click 'Simulate rainfall'.
- Always treat simulation outputs as educational and illustrative, not official forecasts.
"""


def _build_fallback_guide(req: ExplainRequest) -> PreparednessGuide:
    intensity = req.scenario.rainfall_intensity
    duration = req.scenario.duration_hours
    s = req.summary

    summary = (
        f"In this illustrative {intensity} rainfall ({duration}-hour) simulation for "
        f"{req.scenario.area_name}, overall simulated severity is {s.overall_severity}. "
        f"The deterministic model flagged {s.affected_roads_count} of {s.total_roads_count} road segments, "
        f"{s.high_impact_buildings_count} of {s.total_buildings_count} buildings in high-impact zones, "
        f"and {s.affected_facilities_count} of {s.total_facilities_count} facilities as potentially affected."
    )

    observations: List[str] = []
    if req.top_affected_features:
        top_names = ", ".join(f.name for f in req.top_affected_features[:3])
        observations.append(f"Highest simulated pooling concentrated around: {top_names}.")
    else:
        observations.append("No major corridors crossed the high-impact threshold under this lighter rainfall setting.")

    observations.append(
        "Simulated runoff drained from higher terrain slopes into the lowest-elevation pockets of the 700m × 700m tile."
    )

    if s.affected_facilities_count > 0:
        observations.append(
            f"{s.affected_facilities_count} mapped public facility location(s) showed elevated surrounding access impact."
        )
    else:
        observations.append("Mapped public facilities stayed below the flagging threshold in this scenario.")

    steps = [
        "Keep mobile phones charged, store a backup power bank, and keep emergency contacts accessible offline.",
        "Avoid walking, cycling, or driving through moving floodwater or standing water of unknown depth.",
        "Store essential medicines, identity documents, and electronics in waterproof bags above floor level.",
        "Follow official local meteorological and disaster-management advisories during real heavy rain.",
        "Identify official local shelters and elevated meeting points in advance with your household.",
    ]

    if intensity in ("heavy", "extreme") or duration >= 6:
        steps.insert(
            0,
            "Anticipate delays along low-lying streets and check early on elderly or mobility-limited neighbours.",
        )

    limitations = [
        "Educational simulation only — uses a simplified 16×16 overland-flow approximation, not an official hydrological model.",
        "Impact scores (0–100) show relative simulated pooling, not measured water depth in metres or confirmed road closures.",
        "Displayed using built-in offline preparedness guidance (Gemini API key not configured or unreachable).",
    ]

    return PreparednessGuide(
        summary=summary,
        key_observations=observations,
        preparedness_steps=steps[:5],
        limitations=limitations,
    )


def _build_fallback_chat_answer(req: AssistantChatRequest) -> str:
    q = req.question.lower()

    if req.summary is None or req.scenario is None:
        return (
            f"You are currently viewing the 3D terrain of {req.area_name}"
            f"{f' (elevation {req.elevation_range_m})' if req.elevation_range_m else ''}. "
            "No rainfall scenario has been simulated yet—pick an intensity and duration on the left panel "
            "and click 'Simulate rainfall' to see how runoff pools across the lower-elevation areas. "
            "(Offline fallback mode active; add GEMINI_API_KEY in backend/.env for live AI Q&A.)"
        )

    s = req.summary
    sc = req.scenario
    top_roads = [f for f in req.top_affected_features if f.feature_type == "road"]
    top_pois = [f for f in req.top_affected_features if f.feature_type == "facility"]

    if any(word in q for word in ("road", "street", "drive", "route", "travel")):
        names = ", ".join(r.name for r in top_roads[:3]) if top_roads else "none above threshold"
        return (
            f"Under the {sc.rainfall_intensity} ({sc.duration_hours}h) simulation in {sc.area_name}, "
            f"{s.affected_roads_count} of {s.total_roads_count} road segments were flagged as potentially affected "
            f"(highest impact: {names}). This is an educational simulation, not live traffic or emergency routing—"
            "never drive through standing or moving floodwater and always follow official local advisories."
        )

    if any(word in q for word in ("hospital", "school", "shelter", "facility", "clinic")):
        names = ", ".join(p.name for p in top_pois[:3]) if top_pois else "none crossed the flagging threshold"
        return (
            f"The simulation flagged {s.affected_facilities_count} of {s.total_facilities_count} mapped facilities "
            f"({names}) based on simulated pooling in their immediate surroundings. "
            "In a real storm, verify official facility access and shelter status directly with local authorities."
        )

    if any(word in q for word in ("prepare", "safety", "do", "kit", "family", "step")):
        return (
            "General flood-preparedness steps: (1) keep phones charged and emergency contacts saved offline, "
            "(2) protect medicines and documents in waterproof pouches, (3) avoid walking or driving through unknown-depth water, "
            "and (4) follow official local weather and disaster-management bulletins."
        )

    return (
        f"In {sc.area_name}, the {sc.rainfall_intensity} ({sc.duration_hours}h) simulation produced "
        f"{s.overall_severity} severity: {s.affected_roads_count}/{s.total_roads_count} roads, "
        f"{s.high_impact_buildings_count}/{s.total_buildings_count} high-impact buildings, and "
        f"{s.affected_facilities_count}/{s.total_facilities_count} facilities flagged. "
        "Water pools where ground elevation is lowest in the 16×16 terrain grid. "
        "Remember: this is an educational simulation only, not an official flood forecast."
    )


def generate_explanation(req: ExplainRequest) -> ExplainResponse:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    model_name = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"

    if not api_key:
        return ExplainResponse(
            source="fallback",
            model=None,
            notice="GEMINI_API_KEY not configured — showing built-in offline preparedness guide.",
            guide=_build_fallback_guide(req),
        )

    compact_payload = {
        "scenario": req.scenario.model_dump(),
        "summary": req.summary.model_dump(),
        "top_affected_features": [f.model_dump() for f in req.top_affected_features[:6]],
        "assumptions": req.assumptions[:4],
    }

    prompt = (
        "Interpret this Nivara deterministic 3D flood simulation summary and return the structured JSON:\n"
        + json.dumps(compact_payload, indent=2)
    )

    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(
            model=model_name,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=EXPLAIN_SYSTEM_INSTRUCTION,
                response_mime_type="application/json",
                temperature=0.3,
            ),
        )

        raw_text = (response.text or "").strip()
        if raw_text.startswith("```"):
            raw_text = raw_text.strip("`")
            if raw_text.lower().startswith("json"):
                raw_text = raw_text[4:].strip()

        parsed = json.loads(raw_text)
        guide = PreparednessGuide.model_validate(parsed)

        return ExplainResponse(
            source="gemini",
            model=model_name,
            notice="Generated by Gemini from the deterministic simulation summary.",
            guide=guide,
        )
    except (ValidationError, json.JSONDecodeError, Exception) as exc:
        return ExplainResponse(
            source="fallback",
            model=None,
            notice=f"Gemini unavailable ({type(exc).__name__}) — showing built-in offline preparedness guide.",
            guide=_build_fallback_guide(req),
        )


def answer_assistant_question(req: AssistantChatRequest) -> AssistantChatResponse:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    model_name = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"

    if not api_key:
        return AssistantChatResponse(
            source="fallback",
            model=None,
            answer=_build_fallback_chat_answer(req),
        )

    context_obj = {
        "area_name": req.area_name,
        "elevation_range_m": req.elevation_range_m,
        "scenario": req.scenario.model_dump() if req.scenario else None,
        "summary": req.summary.model_dump() if req.summary else None,
        "top_affected_features": [f.model_dump() for f in req.top_affected_features[:6]],
    }

    recent_history = "\n".join(
        f"{m.role.upper()}: {m.content}" for m in req.history[-4:]
    )
    prompt = (
        f"CURRENT 3D WORLD & SIMULATION CONTEXT:\n{json.dumps(context_obj, indent=2)}\n\n"
        f"{f'RECENT CONVERSATION:\n{recent_history}\n\n' if recent_history else ''}"
        f"USER QUESTION: {req.question}"
    )

    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(
            model=model_name,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=CHAT_SYSTEM_INSTRUCTION,
                temperature=0.35,
            ),
        )
        answer = (response.text or "").strip()
        if not answer:
            raise ValueError("Empty Gemini response")

        return AssistantChatResponse(
            source="gemini",
            model=model_name,
            answer=answer,
        )
    except Exception:
        return AssistantChatResponse(
            source="fallback",
            model=None,
            answer=_build_fallback_chat_answer(req),
        )