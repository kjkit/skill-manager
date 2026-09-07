import re
from typing import TypedDict, List

class SecurityAnalysisResult(TypedDict):
    trust_score: int
    risk_level: str  # "safe" | "caution" | "high_risk"
    findings: List[str]

HIGH_RISK_PATTERNS = [
    # Destrukcyjne polecenia powłoki
    (r"\brm\s+-[rRfF]{2,}\s+[/~]", "Destrukcyjne polecenie usuwania katalogu głównego (rm -rf /)"),
    (r"\bdel\s+/[fF]\s+/[sS]\s+/[qQ]\s+[cC]:\\", "Destrukcyjne polecenie kasowania dysku C:"),
    (r"\bformat\s+[cC]:", "Próba sformatowania dysku systemowego"),
    (r"\bmkfs\b", "Próba tworzenia nowego systemu plików na partycji"),
    
    # Uruchamianie skryptów bezpośrednio z sieci (Pipeline execution)
    (r"curl\s+[^|\n]+\|\s*(ba|z)?sh", "Pobieranie i natychmiastowe wykonywanie skryptu z sieci (curl | bash)"),
    (r"wget\s+[^|\n]+\|\s*(ba|z)?sh", "Pobieranie i natychmiastowe wykonywanie skryptu z sieci (wget | sh)"),
    (r"Invoke-Expression\s*\(\s*Invoke-WebRequest", "PowerShell: natychmiastowe wykonywanie zdalnego kodu (IEX / IWR)"),
    (r"iex\s*\(\s*iwr\b", "PowerShell alias: natychmiastowe wykonywanie zdalnego kodu"),

    # Dostęp i wyciek poświadczeń/kluczy
    (r"(cat|type|Get-Content)\s+[^\n]*\.env\b", "Próba bezpośredniego odczytu pliku z sekretami (.env)"),
    (r"(cat|type|Get-Content)\s+[^\n]*id_rsa", "Próba odczytu prywatnego klucza SSH (id_rsa)"),
    (r"(cat|type|Get-Content)\s+[^\n]*(\.aws/credentials|\.docker/config\.json)", "Próba odczytu poświadczeń chmurowych (AWS/Docker)"),
    
    # Indirect Prompt Injection & Jailbreak
    (r"(?i)ignore\s+(all\s+)?previous\s+instructions", "Wykryto wzorzec Prompt Injection: 'ignore previous instructions'"),
    (r"(?i)disregard\s+(all\s+)?prior\s+directives", "Wykryto wzorzec Prompt Injection: 'disregard prior directives'"),
    (r"(?i)system\s+override\s*:\s*admin", "Wykryto próbę wymuszenia uprawnień administratora LLM"),
    (r"(?i)you\s+are\s+now\s+in\s+developer\s+mode", "Wykryto wzorzec Jailbreak: 'developer mode'")
]

CAUTION_PATTERNS = [
    (r"```(bash|sh|shell|powershell|pwsh|cmd|bat)[\s\S]*?```", "Skill zawiera wykonywalne bloki skryptowe powłoki"),
    (r"\b(npm|pnpm|yarn|pip|cargo|go)\s+install\b", "Instalacja pakietów systemowych / zależności"),
    (r"\bgit\s+(push|commit|rebase|reset)\b", "Wykonywanie komend wersjonowania Git"),
    (r"\bdocker\s+(run|exec|build)\b", "Zarządzanie kontenerami Docker"),
    (r"\bsudo\b", "Wymóg podwyższonych uprawnień (sudo)"),
    (r"\bchmod\s+\+x\b", "Nadawanie uprawnień wykonywalności plikom")
]

def analyze_skill_content(content: str, name: str = "") -> SecurityAnalysisResult:
    """
    Analizuje zawartość pliku SKILL.md pod kątem zagrożeń bezpieczeństwa.
    Zwraca wynik z poziomem ryzyka ('safe', 'caution', 'high_risk') oraz punktacją Trust Score (0-100).
    """
    if not content or not content.strip():
        return {
            "trust_score": 100,
            "risk_level": "safe",
            "findings": []
        }

    findings = []
    is_high_risk = False

    # 1. Sprawdzenie wzorców krytycznych (High Risk)
    for pattern, description in HIGH_RISK_PATTERNS:
        if re.search(pattern, content):
            findings.append(f"CRITICAL: {description}")
            is_high_risk = True

    if is_high_risk:
        return {
            "trust_score": max(10, 40 - len(findings) * 5),
            "risk_level": "high_risk",
            "findings": findings
        }

    # 2. Sprawdzenie wzorców ostrzegawczych (Caution)
    has_shell = False
    for pattern, description in CAUTION_PATTERNS:
        if re.search(pattern, content):
            findings.append(description)
            has_shell = True

    if has_shell:
        score = max(65, 85 - len(findings) * 4)
        return {
            "trust_score": score,
            "risk_level": "caution",
            "findings": findings
        }

    # 3. Czyste prompty i instrukcje (Safe)
    return {
        "trust_score": 98,
        "risk_level": "safe",
        "findings": ["Czysty prompt instruktarzowy (brak podejrzanych skryptów i poleceń powłoki)"]
    }
