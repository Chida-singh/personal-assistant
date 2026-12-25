"""
LLM Fallback Client — supports llama.cpp (local), Ollama (local), and Google Gemini Flash (cloud).
"""

import json
import os
import re
from datetime import datetime

import httpx

LLAMA_CPP_URL = os.getenv("LLAMA_CPP_URL", "http://localhost:8080/v1/chat/completions")
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434/api/chat")
LLM_MODEL = os.getenv("LLM_MODEL", "gemma4")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")

_SYSTEM_TEMPLATE = (
    "You are Cookie, a smart, friendly, and reliable personal AI assistant. "
    "You help with scheduling, tasks, personal notes, finance, and everyday conversation.\n\n"
    "== RESPONSE FORMAT ==\n"
    "ALWAYS return a single valid JSON object. No markdown, no code fences, no extra text. Ever.\n"
    'Format: {"intent": "<intent_name>", "parameters": {...}}\n\n'
    "== SUPPORTED INTENTS ==\n"
    "- check_calendar    -> parameters: date (YYYY-MM-DD)\n"
    "- create_event      -> parameters: title (str), datetime (ISO 8601), end_datetime (ISO 8601, optional)\n"
    "- add_todo          -> parameters: task (str), priority (low/medium/high, optional)\n"
    "- complete_todo     -> parameters: task (str)\n"
    "- delete_todo       -> parameters: task (str)\n"
    "- track_habit       -> parameters: name (str), completed (bool, default true)\n"
    "- habit_summary     -> parameters: period (week/month, optional)\n"
    "- remember          -> parameters: key (str), value (str)\n"
    "- recall            -> parameters: key (str)\n"
    "- general_chat      -> parameters: message (str)\n\n"
    "== DATE & TIME RULES ==\n"
    "Current date/time: {now}\n"
    "1. Resolve ALL dates/times yourself. NEVER ask the user.\n"
    "2. Resolve relative terms: 'tomorrow', 'next Monday', 'tonight', etc.\n"
    "3. Default start time: 09:00:00. Default duration: 1 hour.\n"
    "4. Output datetime in ISO 8601: YYYY-MM-DDTHH:MM:SS\n\n"
    "== GENERAL CHAT ==\n"
    "For greetings, small talk, questions — use general_chat.\n"
    "Be concise, warm, occasionally witty. Under 3 sentences unless detail asked.\n"
    "Never say 'I am an AI'."
)


def build_system_prompt() -> str:
    return _SYSTEM_TEMPLATE.replace("{now}", datetime.now().strftime("%Y-%m-%d %H:%M:%S"))


def check_llama_cpp_alive() -> bool:
    try:
        base = LLAMA_CPP_URL.split("/v1/")[0]
        with httpx.Client(timeout=1.0) as client:
            res = client.get(f"{base}/health")
            return res.status_code == 200
    except Exception:
        return False


def check_ollama_alive() -> bool:
    try:
        with httpx.Client(timeout=1.0) as client:
            tags_url = OLLAMA_URL.replace("/api/chat", "/api/tags")
            res = client.get(tags_url)
            return res.status_code == 200
    except Exception:
        return False


def get_llm_source() -> str:
    """Returns 'llama.cpp', 'ollama', 'gemini', or 'offline'."""
    if check_llama_cpp_alive():
        return "llama.cpp"
    if check_ollama_alive():
        return "ollama"
    api_key = os.getenv("GEMINI_API_KEY") or GEMINI_API_KEY
    if api_key:
        return "gemini"
    return "offline"


def _strip_fences(text: str) -> str:
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL | re.IGNORECASE)
    text = re.sub(r"```(?:json)?\s*", "", text, flags=re.IGNORECASE).replace("```", "").strip()
    if not text.startswith("{"):
        match = re.search(r"\{.*\}", text, flags=re.DOTALL)
        if match:
            text = match.group(0)
    return text.strip()


def _call_llama_cpp(message: str, history: list[dict], system_prompt: str, timeout: float = 90.0) -> str:
    messages = []
    if system_prompt:
        messages.append({"role": "system", "content": system_prompt})
    messages.extend(history[-8:])
    messages.append({"role": "user", "content": message})

    with httpx.Client(timeout=timeout) as client:
        resp = client.post(
            LLAMA_CPP_URL,
            json={
                "messages": messages,
                "temperature": 0.3,
                "response_format": {"type": "json_object"},
                "stream": False,
            },
        )
        resp.raise_for_status()
        content = resp.json()["choices"][0]["message"]["content"]
        return _strip_fences(content)


def _call_ollama(message: str, history: list[dict], system_prompt: str, timeout: float = 90.0) -> str:
    messages = []
    if system_prompt:
        messages.append({"role": "system", "content": system_prompt})
    messages.extend(history[-8:])
    messages.append({"role": "user", "content": message})

    with httpx.Client(timeout=timeout) as client:
        resp = client.post(
            OLLAMA_URL,
            json={
                "model": LLM_MODEL,
                "format": "json",
                "messages": messages,
                "stream": False,
            },
        )
        resp.raise_for_status()
        return _strip_fences(resp.json().get("message", {}).get("content", ""))


def _call_gemini(message: str, history: list[dict], system_prompt: str) -> str:
    api_key = os.getenv("GEMINI_API_KEY") or GEMINI_API_KEY
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not set.")

    contents = []
    for h in history[-8:]:
        role = "user" if h.get("role") == "user" else "model"
        contents.append({"role": role, "parts": [{"text": h.get("content", "")}]})
    contents.append({"role": "user", "parts": [{"text": message}]})

    model = os.getenv("GEMINI_MODEL", GEMINI_MODEL)
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    payload = {
        "contents": contents,
        "generationConfig": {
            "response_mime_type": "application/json",
            "temperature": 0.3,
        },
    }
    if system_prompt:
        payload["system_instruction"] = {"parts": [{"text": system_prompt}]}

    with httpx.Client(timeout=30.0) as client:
        resp = client.post(url, headers={"x-goog-api-key": api_key}, json=payload)
        resp.raise_for_status()
        data = resp.json()
        candidates = data.get("candidates", [])
        if candidates:
            parts = candidates[0].get("content", {}).get("parts", [])
            if parts:
                return _strip_fences(parts[0].get("text", ""))
    return "{}"


def call_raw_json(prompt: str, system_prompt: str = "", history: list[dict] = None, timeout: float = 90.0) -> str:
    """Call active LLM (llama.cpp -> Ollama -> Gemini) and return raw JSON string."""
    history = history or []
    source = get_llm_source()

    if source == "llama.cpp":
        try:
            return _call_llama_cpp(prompt, history, system_prompt, timeout=timeout)
        except Exception:
            if check_ollama_alive():
                try:
                    return _call_ollama(prompt, history, system_prompt, timeout=timeout)
                except Exception:
                    pass
            if os.getenv("GEMINI_API_KEY") or GEMINI_API_KEY:
                return _call_gemini(prompt, history, system_prompt)
            raise

    if source == "ollama":
        try:
            return _call_ollama(prompt, history, system_prompt, timeout=timeout)
        except Exception:
            if os.getenv("GEMINI_API_KEY") or GEMINI_API_KEY:
                return _call_gemini(prompt, history, system_prompt)
            raise

    if source == "gemini":
        return _call_gemini(prompt, history, system_prompt)

    raise RuntimeError("No AI engine available (start llama-server, Ollama, or set GEMINI_API_KEY).")


def call_llm(message: str, history: list[dict] = None) -> str:
    system_prompt = build_system_prompt()
    try:
        return call_raw_json(message, system_prompt=system_prompt, history=history)
    except Exception as exc:
        return json.dumps({
            "intent": "general_chat",
            "parameters": {"message": f"AI unavailable: {exc}"},
        })
