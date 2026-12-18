import hmac
from typing import Literal
from fastapi import FastAPI, Header, HTTPException
from huggingface_hub import InferenceClient
from pydantic import BaseModel, Field

from app.config import settings

app = FastAPI(title="EndowIT OS AI Service", version="1.0.0")


class LeadAssistRequest(BaseModel):
    task_type: Literal["summarize_lead", "draft_reply", "translate"]
    language: Literal["en", "ta"] = "en"
    lead_name: str = Field(..., min_length=1, max_length=120)
    course_name: str = Field(default="IT / Digital Marketing Program", max_length=160)
    stage: str = Field(default="New Lead", max_length=64)
    notes: str = Field(default="", max_length=4000)


class LeadAssistResponse(BaseModel):
    ok: bool
    provider: str = "huggingface"
    model: str
    language: Literal["en", "ta"]
    output: str


def verify_shared_secret(x_ai_service_secret: str | None) -> None:
    expected = settings.ai_service_shared_secret.strip()
    if not expected:
        raise HTTPException(status_code=503, detail="AI_SERVICE_SHARED_SECRET is not configured")
    if not x_ai_service_secret or not hmac.compare_digest(x_ai_service_secret, expected):
        raise HTTPException(status_code=401, detail="Unauthorized AI service request")


def build_prompt(req: LeadAssistRequest) -> str:
    lang_instruction = (
        "Respond strictly in natural, polite Tamil (தமிழ்) suitable for an Indian training academy counsellor."
        if req.language == "ta"
        else "Respond in clear, professional English suitable for an Indian training academy counsellor."
    )
    if req.task_type == "summarize_lead":
        return (
            f"{lang_instruction}\n"
            f"Summarize this academy lead in 3 concise bullet points and suggest the next counsellor action.\n"
            f"Lead: {req.lead_name} | Course: {req.course_name} | Stage: {req.stage}\n"
            f"Notes: {req.notes or 'No prior notes.'}"
        )
    if req.task_type == "translate":
        return (
            f"{lang_instruction}\n"
            f"Translate and adapt the following academy counselling note clearly:\n{req.notes}"
        )
    return (
        f"{lang_instruction}\n"
        f"Draft a warm, concise WhatsApp/call follow-up message for {req.lead_name} "
        f"interested in {req.course_name} (current stage: {req.stage}).\n"
        f"Context: {req.notes or 'Initial enquiry follow-up.'}"
    )


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "endowit-ai-service",
        "hf_configured": bool(settings.hf_token.strip()),
        "model": settings.hf_default_model,
        "languages": ["en", "ta"],
    }


@app.post("/v1/leads/assist", response_model=LeadAssistResponse)
def lead_assist(
    payload: LeadAssistRequest,
    x_ai_service_secret: str | None = Header(default=None),
):
    verify_shared_secret(x_ai_service_secret)
    if not settings.hf_token.strip():
        raise HTTPException(status_code=503, detail="HF_TOKEN is not configured")

    client = InferenceClient(token=settings.hf_token.strip(), timeout=20.0)
    prompt = build_prompt(payload)
    completion = client.chat_completion(
        model=settings.hf_default_model,
        messages=[
            {"role": "system", "content": "You are EndowIT Academy's bilingual (English & Tamil) CRM assistant."},
            {"role": "user", "content": prompt},
        ],
        max_tokens=350,
        temperature=0.4,
    )
    text = (completion.choices[0].message.content or "").strip()
    return LeadAssistResponse(
        ok=True,
        model=settings.hf_default_model,
        language=payload.language,
        output=text,
    )
