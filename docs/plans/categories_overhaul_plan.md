# Plan wdrożenia: Reorganizacja Kategorii Skilli (Categories Overhaul Plan)

## Cel

Obecny system kategorii opiera się na prostej heurystyce `get_high_level_group()` w `config.py`, która przypisuje każdy skill do **jednej** z 7 grup na podstawie pola `category` ze `SKILL.md`. Problem: wiele skilli ląduje w „Inne / Nieskategoryzowane" bo ich kategoria nie pasuje do żadnego wzorca.

Zmieniamy na system **wielokategoryczny** — każdy skill może należeć do wielu kategorii jednocześnie, a filtry działają jako niezależne multi-selekcja (zawężanie wyników).

---

## Proponowane kategorie (nowe rangi)

Na podstawie przeglądniętej listy skilli z repozytorium `antrophics_oficial` proponuję następujące kategorie:

| Kategoria | Emoji | Przykładowe skille |
|---|---|---|
| **Programowanie** | 💻 | code-review, mcp-builder, webapp-testing |
| **Web & Frontend** | 🌐 | frontend-design, web-artifacts-builder |
| **AI & Agentowe** | 🤖 | skill-creator, mcp-builder |
| **Dokumenty & Pliki** | 📄 | docx, pdf, pptx, xlsx |
| **Automatyzacja** | ⚡ | skill-creator, webapp-testing |
| **Komunikacja & Treści** | ✍️ | internal-comms, slack-gif-creator, theme-factory |
| **Design & UI** | 🎨 | frontend-design, theme-factory, slack-gif-creator |
| **Analityka** | 🔍 | skill-creator (evals), xlsx, pdf — analizy techniczne, biznesowe, architektura rozwiązań |
| **Dane & Nauka** | 📊 | xlsx, pdf |
| **DevOps & Chmura** | ☁️ | (skille z innych repozytoriów) |
| **Bezpieczeństwo** | 🔒 | (skille z innych repozytoriów) |
| **Biznes & Marketing** | 💼 | internal-comms, content, seo |

> [!NOTE]
> Kategorie są dodawane dynamicznie na podstawie mapowania słów kluczowych — nie wymagają ręcznego tagowania każdego skilla.

---

## Architektura rozwiązania

### Podejście: Multi-Kategorie przez Mapowanie + Data Attribute

1. **Backend (`config.py`):** Zamiast `get_high_level_group()` zwracającej jeden string, nowa funkcja `get_skill_categories(cat, name, desc)` zwraca **listę** kategorii (np. `["Dokumenty & Pliki", "Automatyzacja"]`).

2. **Backend (`skills.py`):** Pole `groups` (lista) zamiast `group` (string) w obiekcie skilla zwracanym przez `/api/skills`.

3. **Frontend (`app.js`):**
   - Karty skilli mają atrybut `data-groups` z listą kategorii jako JSON (np. `["Dokumenty & Pliki", "Web & Frontend"]`).
   - `currentFilter` staje się `Set` aktywnych kategorii (multi-selekcja).
   - Logika filtrowania: skill jest widoczny, gdy jego `groups` przecina się z `currentFilter` (OR — wystarczy jedna wspólna kategoria).
   - Kliknięcie kategorii **przełącza** ją (toggle), nie resetuje innych.
   - Przycisk „Wszystkie" czyści selekcję.

4. **Frontend (`index.html` + `styles.css`):** Filtry kategorii wizualnie jako **multi-select pills** z zaznaczonym stanem (kolor gradientowy gdy aktywny).

---

## Proponowane Zmiany w Kodzie

### Component: Backend

#### [MODIFY] `backend/config.py`

```diff
- DEV_CATS = [...]
- CLOUD_CATS = [...]
- ...
-
- def get_high_level_group(cat):
-     ...
-     return "Inne / Nieskategoryzowane"

+ CATEGORY_MAP = {
+     "Programowanie": ["dev", "code", "test", "javascript", "python", "framework", "backend", "programming", "granular"],
+     "Web & Frontend": ["web", "front", "html", "css", "react", "vue", "artifact", "ui", "design", "landing"],
+     "AI & Agentowe": ["ai", "ml", "agent", "agentic", "llm", "skill", "mcp", "model"],
+     "Dokumenty & Pliki": ["docx", "pdf", "pptx", "xlsx", "word", "doc", "file", "document", "spreadsheet", "slide"],
+     "Automatyzacja": ["auto", "workflow", "n8n", "zapier", "make", "integr", "test", "builder"],
+     "Komunikacja & Treści": ["comms", "internal", "communic", "content", "copy", "email", "report", "slack", "gif", "newsletter"],
+     "Design & Wizualizacja": ["design", "theme", "style", "visual", "gif", "image", "presentation", "slide"],
+     "Analityka": ["analyt", "analiz", "analy", "architect", "system", "tech", "business", "evaluat", "assess", "review", "audit", "benchmark", "diagnos", "insight", "report", "spec", "requir"],
+     "DevOps & Chmura": ["cloud", "infra", "ops", "docker", "kubernetes", "ci", "deploy", "serverless"],
+     "Bezpieczeństwo": ["sec", "audit", "cyber", "penetr", "vuln", "snyk"],
+     "Dane & Nauka": ["data", "science", "math", "analytics", "excel", "table", "sheet"],
+     "Biznes & Marketing": ["biz", "market", "sales", "seo", "crm", "business"],
+ }
+
+ def get_skill_categories(cat, name="", desc=""):
+     """Returns a list of category labels for a skill based on its category, name, and description."""
+     text = f"{cat} {name} {desc}".lower()
+     matched = []
+     for label, keywords in CATEGORY_MAP.items():
+         if any(kw in text for kw in keywords):
+             matched.append(label)
+     return matched if matched else ["Inne / Nieskategoryzowane"]
```

#### [MODIFY] `backend/skills.py`

```diff
- from backend.config import ..., get_high_level_group
+ from backend.config import ..., get_skill_categories

- s["group"] = get_high_level_group(s.get("category", "uncategorized"))
+ s["groups"] = get_skill_categories(
+     s.get("category", ""),
+     s.get("name", ""),
+     s.get("description", "")
+ )
```

---

### Component: Frontend

#### [MODIFY] `frontend/app.js`

**Zmiana 1: `currentFilter` → `currentFilters` (Set)**
```diff
- let currentFilter = 'all';
+ let currentFilters = new Set(); // pusty = Wszystkie
```

**Zmiana 2: Karta skilla → atrybut `data-groups`**
```diff
- card.setAttribute('data-category', s.group);
+ card.setAttribute('data-groups', JSON.stringify(s.groups || []));
```

**Zmiana 3: `renderFilters()` — multi-select pills z togglem**
```js
function renderFilters() {
    // Zbierz wszystkie unikalne kategorie
    const allGroups = new Set();
    skills.forEach(s => (s.groups || []).forEach(g => allGroups.add(g)));
    
    // Renderuj przyciski z licznikiem
    filterContainer.innerHTML = '<button class="filter-btn active" data-filter="all">Wszystkie</button>';
    allGroups.forEach(name => {
        const count = skills.filter(s => (s.groups || []).includes(name)).length;
        filterContainer.innerHTML += `<button class="filter-btn" data-filter="${name}">${name} (${count})</button>`;
    });
    
    // Toggle logika (multi-select)
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const filter = btn.getAttribute('data-filter');
            if (filter === 'all') {
                currentFilters.clear();
                document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
            } else {
                document.querySelector('.filter-btn[data-filter="all"]').classList.remove('active');
                if (currentFilters.has(filter)) {
                    currentFilters.delete(filter);
                    btn.classList.remove('active');
                } else {
                    currentFilters.add(filter);
                    btn.classList.add('active');
                }
                if (currentFilters.size === 0) {
                    document.querySelector('.filter-btn[data-filter="all"]').classList.add('active');
                }
            }
            filterSkills();
        });
    });
}
```

**Zmiana 4: `filterSkills()` — OR logika multi-kategorii**
```diff
- const matchesFilter = (currentFilter === 'all' || cat === currentFilter);
+ const groups = JSON.parse(card.getAttribute('data-groups') || '[]');
+ const matchesFilter = currentFilters.size === 0 || groups.some(g => currentFilters.has(g));
```

#### [MODIFY] `frontend/styles.css`

Aktualizacja stylów `.filter-btn` — dodanie możliwości wyświetlenia wielu aktywnych przycisków jednocześnie (emojii, bardziej wyróżnione tło aktywne).

---

## Plan Weryfikacji

### Manualna
1. Uruchomić backend i sprawdzić `/api/skills` — każdy skill powinien mieć pole `groups` jako lista.
2. Otworzyć frontend → zobaczyć nowe kategorie z licznikami.
3. Kliknąć np. „Dokumenty & Pliki" → lista zawęża się do 5 skilli (docx, pdf, pptx, xlsx, theme-factory).
4. Kliknąć dodatkowo „Design & Wizualizacja" → lista powinna rozszerzyć się o skille z tej kategorii (OR).
5. Kliknąć „Wszystkie" → reset, widać wszystkie.

---

> [!NOTE]
> Backward compatibility: Pole `group` (string) zostanie zachowane w API jako alias dla pierwszej kategorii w `groups`, żeby inne części kodu (np. wersjonowanie) nie wymagały zmian.

*Proszę o kliknięcie **Proceed**, aby zatwierdzić plan.*
