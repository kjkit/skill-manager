// ==============================================================================
// MODUŁ INTERNACJONALIZACJI I LOKALIZACJI (I18N ARCHITECTURE & DOM DATA BINDING)
//
// Analiza Wymagań Funkcjonalnych (REQ-I18N-01):
// 1. Dwuetapowa detekcja języka (Language Resolution Cascade):
//    a) Wybór jawny użytkownika zapisany w pamięci trwałej przeglądarki (localStorage 'preferred_lang').
//    b) Heurystyczna detekcja ustawień systemowych (navigator.language): język polski ('pl*') -> PL,
//       wszystkie pozostałe lokalizacje domyślnie mapowane na wersję międzynarodową -> EN.
// 2. Deklaratywne wiązanie danych (Declarative DOM Binding):
//    W celu zachowania separacji logiki od prezentacji, szablony HTML wykorzystują atrybuty danych:
//    - 'data-i18n': dynamiczna podmiana zawartości tekstowej (textContent).
//    - 'data-i18n-placeholder': lokalizacja pól wejściowych formularzy (placeholder).
//    - 'data-i18n-title': lokalizacja dymków pomocniczych (title / tooltip).
// 3. Strategia odporności na braki (Fail-safe Fallback Strategy):
//    Brakujące klucze w słowniku docelowym (np. EN) są kaskadowo uzupełniane z bazowego słownika (PL).
// ==============================================================================

const CATEGORY_TRANSLATIONS = {
    "Programowanie": { pl: "Programowanie", en: "Programming & Code" },
    "Web & Frontend": { pl: "Web & Frontend", en: "Web & Frontend" },
    "AI & Agentowe": { pl: "AI & Agentowe", en: "AI & Agentic" },
    "Dokumenty & Pliki": { pl: "Dokumenty & Pliki", en: "Documents & Files" },
    "Automatyzacja": { pl: "Automatyzacja", en: "Automation & Workflows" },
    "Komunikacja & Treści": { pl: "Komunikacja & Treści", en: "Communication & Content" },
    "Design & Wizualizacja": { pl: "Design & Wizualizacja", en: "Design & Visuals" },
    "Analityka": { pl: "Analityka", en: "Analytics & Architecture" },
    "DevOps & Chmura": { pl: "DevOps & Chmura", en: "DevOps & Cloud" },
    "Bezpieczeństwo": { pl: "Bezpieczeństwo", en: "Security & SecOps" },
    "Dane & Nauka": { pl: "Dane & Nauka", en: "Data & Science" },
    "Biznes & Marketing": { pl: "Biznes & Marketing", en: "Business & Marketing" },
    "Inne / Nieskategoryzowane": { pl: "Inne / Nieskategoryzowane", en: "Other / Uncategorized" },
    "uncategorized": { pl: "Nieskategoryzowane", en: "Uncategorized" }
};

const TRANSLATIONS = {
    pl: {
        // App Header & Branding
        "app.title": "AgentsSkillsManager - Katalog Umiejętności Agenta",
        "brand.title": "AgentsSkillsManager",
        "network.online": "Online",
        "network.online.title": "Połączono z siecią (API GitHub aktywne)",
        "network.offline": "Baza lokalna",
        "network.offline.title": "Tryb offline: pracujesz na lokalnej bazie skilli",
        "header.profiles": "📦 Profile",
        "header.profiles.title": "Zarządzaj profilami i stosami skilli",
        "header.new_skill": "➕ Nowy Skill",
        "header.new_skill.title": "Stwórz nowy autorski skill",
        "header.security": "🛡️ Bezpieczeństwo",
        "header.security.title": "Strażnik reguł i bezpieczeństwa projektu",
        "header.repos": "📁 Repozytoria",
        "header.repos.title": "Zarządzaj repozytoriami skilli",

        // Project Context Selector
        "project.label": "Projekt lokalny:",
        "project.placeholder": "Kliknij 'Wybierz folder', aby wybrać projekt na swoim PC...",
        "project.browse_btn": "Wybierz folder",
        "project.browse_btn.title": "Wybierz lokalny katalog projektu",
        "project.clear_btn": "Wyczyść",
        "project.clear_btn.title": "Wyczyść ścieżkę i przełącz na kontekst globalny",
        "project.status_global": "Instalacja globalna",
        "project.status_project": "Instalacja w projekcie",

        // Search & Stats
        "search.placeholder": "Wyszukaj umiejętność po nazwie, opisie lub tagach... (Naciśnij '/' aby szukać)",
        "search.clear.title": "Wyczyść wyszukiwanie",
        "search.matched": "Dopasowano:",
        "stats.all": "Wszystkie",
        "stats.skills_count": "Wyświetlono {count} z {total}",

        // Status Tabs
        "status.label": "Status:",
        "status.all": "Wszystkie",
        "status.installed": "Zainstalowane",
        "status.in_project": "W projekcie",
        "status.global": "Globalnie",
        "status.not_installed": "Niezainstalowane",
        "status.to_update": "Do aktualizacji",
        "status.vulnerable": "Podatności!",
        "status.clean": "Bezpieczne",
        "status.attention_vuln": "Uwaga: podatność!",
        "status.clean_skills": "Skille bez podatności",

        // Repo Filters & Batch Actions
        "filter.repository": "Repozytorium:",
        "batch.select_all": "Zaznacz wszystkie",
        "batch.selected_count": "Wybrano: {count}",
        "batch.uninstall_btn": "Odinstaluj wybrane",

        // Help Bar
        "help.bar_title": "Objaśnienie oznaczeń na kafelkach",
        "help.agy_claude": "Wskaźniki stanu dla Google Antigravity oraz Claude AI",
        "help.global": "Instalacja globalna w systemie (🟢 Zainstalowany / ⚪ Brak)",
        "help.project": "Instalacja lokalna w otwartym projekcie (🟢 Zainstalowany / ⚪ Brak)",
        "help.update": "W repozytorium znajduje się nowsza wersja skilla",
        "help.update_badge": "Dostępna aktualizacja",
        "help.custom": "Skill zmodyfikowany lokalnie (automatyczny 3-Way Merge przy update)",
        "help.custom_badge": "✏️ Zmiany własne",
        "help.sec_status": "Status weryfikacji bezpieczeństwa kodu skilla",
        "help.sec_clean": "✅ Bezpieczny",
        "help.sec_vuln": "⚠️ Podatności",
        "help.stars": "Liczba gwiazdek repozytorium źródłowego na GitHubie",
        "help.stars_badge": "⭐ Gwiazdki GitHub",

        // Skill Card Actions & Badges
        "card.explore": "Eksploruj",
        "card.explore.title": "Eksploruj katalog ze skillem",
        "card.download_zip": "ZIP",
        "card.download_zip_title": "Pobierz archiwum ZIP ze skillem na swój komputer",
        "card.edit": "Edytuj",
        "card.edit.title": "Edytuj instrukcję SKILL.md",
        "card.update": "Aktualizuj",
        "card.update.title": "Zaktualizuj skill do nowszej wersji",
        "card.uninstall": "Odinstaluj",
        "card.uninstall.title": "Odinstaluj skill",
        "card.install": "Instaluj",
        "card.install.title": "Zainstaluj skill",
        "card.install_project": "+ Do projektu",
        "card.install_project.title": "Zainstaluj tę umiejętność w aktywnym projekcie lokalnym",
        "card.install_global": "+ Globalnie",
        "card.install_global.title": "Zainstaluj tę umiejętność w środowisku globalnym",
        "card.uninstall_project.title": "Odinstaluj tę umiejętność z aktywnego projektu",
        "card.uninstall_global.title": "Odinstaluj tę umiejętność ze środowiska globalnego",
        "card.updating": "Aktualizowanie...",
        "card.installing": "Instalowanie...",
        "card.updated": "Zaktualizowano!",
        "card.installed": "Zainstalowano!",
        "card.uninstalling": "Odinstalowywanie...",
        "card.removed": "Usunięto!",
        "card.error": "Błąd!",
        "card.has_update": "Dostępna aktualizacja",
        "card.has_update.title": "Zainstalowana wersja: v{instVer}, dostępna: v{availVer}",
        "card.customized": "✏️ Zmiany własne",
        "card.customized.title": "Ten skill zawiera Twoje autorskie modyfikacje. Podczas aktualizacji zostaną one scalone (3-Way Merge).",
        "card.sec_clean": "✅ Bezpieczny",
        "card.sec_vulnerable": "⚠️ Wykryto podatności ({count})",
        "card.sec_vulnerable.title": "Kliknij, aby zobaczyć wykryte podatności",
        "card.source_repo": "Repozytorium źródłowe: {repo}",
        "card.duplicate_repo": "Ten skill występuje w wielu repozytoriach. Źródło: {repo}",
        "card.conflict_installed": "⚠️ Zainstalowano z: {repo}",
        "card.conflict_installed.title": "W systemie zainstalowano wersję tego skilla z repozytorium: {repo}",
        "card.stars_tooltip": "Liczba gwiazdek repozytorium na GitHubie: {count}",
        "card.indicator_yes": "Tak",
        "card.indicator_no": "Nie",
        "card.indicator_tooltip": "{sys} - Globalnie: {global}{projectInfo}",
        "card.indicator_in_project": ", W projekcie: {proj}",
        "card.trust_high_risk": "🔴 Zagrożenie ({score})",
        "card.trust_vulnerable": "🔴 Podatności: {count} ({score})",
        "card.trust_caution": "🟡 Skrypty ({score})",
        "card.trust_safe": "🟢 Bezpieczny ({score})",
        "card.clean_prompt": "Czysty prompt",
        "card.security_analysis": "Analiza bezpieczeństwa:\n{findings}",

        // Loading & Empty States
        "state.loading": "Ładowanie bazy danych umiejętności...",
        "state.syncing": "Pobieranie repozytoriów umiejętności... ({completed}/{total}: {repo})",
        "state.first_run_wait": "Trwa pobieranie repozytoriów umiejętności ze zdalnych źródeł... Proszę czekać.",
        "state.no_results": "Nie znaleziono umiejętności spełniających wybrane kryteria.",
        "state.repo_not_downloaded_title": "Repozytorium '{name}' nie zostało jeszcze pobrane",
        "state.repo_not_downloaded_desc": "Pobierz to repozytorium, aby przeglądać i instalować zawarte w nim umiejętności.",
        "state.load_more": "Wczytaj więcej umiejętności",
        "state.load_info": "Wyświetlono {rendered} z {total}",
        "state.server_error": "❌ Błąd ładowania danych z serwera FastAPI. Upewnij się, że backend działa poprawnie.",

        // Modal: Repositories
        "modal.repo.title": "📁 Zarządzaj Repozytoriami Umiejętności",
        "modal.repo.registered": "Zarejestrowane Repozytoria:",
        "modal.repo.update_all": "🔄 Aktualizuj wszystkie",
        "modal.repo.add_title": "Dodaj Nowe Repozytorium Git:",
        "modal.repo.url_label": "Adres URL Repozytorium (.git):",
        "modal.repo.url_placeholder": "https://github.com/.../repo.git",
        "modal.repo.name_label": "Przyjazna Nazwa (opcjonalnie):",
        "modal.repo.name_placeholder": "np. custom-agentic-skills",
        "modal.repo.submit_btn": "Klonuj i Dodaj",
        "modal.repo.btn_download": "Pobierz",
        "modal.repo.btn_downloading": "Pobieranie...",
        "modal.repo.btn_downloaded": "Pobrane!",
        "modal.repo.btn_update": "Aktualizuj",
        "modal.repo.btn_updating": "Aktualizowanie...",
        "modal.repo.btn_updated": "Zaktualizowano!",
        "modal.repo.btn_remove": "Usuń",
        "modal.repo.rename_title": "Zmień przyjazną nazwę",
        "modal.repo.rename_prompt": "Podaj nową nazwę dla repozytorium '{name}':",
        "modal.repo.delete_confirm": "Czy na pewno chcesz usunąć repozytorium '{name}' i wszystkie powiązane pliki z dysku?",
        "modal.repo.status_scanning": "Skanowanie Snyk...",
        "modal.repo.status_clean": "✅ Przeskanowano: Bezpieczne{time}",
        "modal.repo.status_vulnerable": "⚠️ Podatności: {skills} skilli ({findings} wykryć){time}",
        "modal.repo.status_not_downloaded": "📥 Dostępne do pobrania",
        "modal.repo.status_unknown": "Status: Nieznany",
        "modal.repo.open_gh": "Otwórz repozytorium na GitHubie ({url})",
        "modal.repo.local_path": "Ścieżka lokalna: {path}",
        "modal.repo.last_commit": "Commit:",
        "modal.repo.no_commit_info": "Brak danych o commitach",
        "modal.repo.commit_tooltip": "Ostatni commit: {hash}\nData: {date}\nWiadomość: {message}",

        // Modal: Skill Crafter
        "modal.crafter.title": "➕ Kreator Nowego Skilla (Skill Crafter)",
        "modal.crafter.subtitle": "Twórz autorskie procedury i umiejętności z poprawnym nagłówkiem YAML i strukturą",
        "modal.crafter.name_label": "Nazwa skilla (identyfikator):",
        "modal.crafter.name_placeholder": "np. custom-code-auditor",
        "modal.crafter.category_label": "Kategoria główna:",
        "modal.crafter.desc_label": "Krótki opis (YAML Frontmatter description):",
        "modal.crafter.desc_placeholder": "Jednoliniowy opis działania umiejętności...",
        "modal.crafter.triggers_label": "Kiedy używać (Triggery / Słowa kluczowe):",
        "modal.crafter.triggers_placeholder": "np. Użyj tego skilla, gdy użytkownik pyta o...",
        "modal.crafter.instructions_label": "Treść instrukcji Markdown (Reguły, kroki, przykłady):",
        "modal.crafter.instructions_placeholder": "# Procedura działania\n1. Krok pierwszy...\n2. Krok drugi...",
        "modal.crafter.context_project": "Lokalizacja: Instalacja w aktywnym projekcie ({path})",
        "modal.crafter.context_global": "Lokalizacja: Instalacja globalna w środowisku użytkownika",
        "modal.crafter.cancel_btn": "Anuluj",
        "modal.crafter.submit_btn": "🚀 Utwórz i Zarejestruj Skill",

        // Modal: Guardrails
        "modal.guard.title": "🛡️ Strażnik Reguł Projektu (SecOps & Guardrails)",
        "modal.guard.subtitle": "Wymuszaj twarde polityki bezpieczeństwa dla agentów AI w środowisku roboczym",
        "modal.guard.context_label": "Kontekst reguł: ",
        "modal.guard.context_global": "Środowisko globalne użytkownika",
        "modal.guard.context_project": "Projekt lokalny ({path})",
        "modal.guard.loading": "Ładowanie reguł...",
        "modal.guard.switch_title": "Włącz lub wyłącz regułę",

        // Modal: Profiles & Bundles
        "modal.profiles.title": "📦 Pakiety i Stosy Skilli (Skill Bundles)",
        "modal.profiles.subtitle": "Błyskawiczna instalacja gotowych zestawów narzędzi dla całego projektu",
        "modal.profiles.loading": "Ładowanie pakietów...",
        "modal.profiles.empty": "Brak zdefiniowanych profili.",
        "modal.profiles.install_btn": "⚡ Zainstaluj zestaw ({location})",
        "modal.profiles.delete_btn": "🗑️ Usuń",
        "modal.profiles.save_box_title": "💾 Zapisz aktualnie zainstalowane skille jako nowy profil",
        "modal.profiles.name_placeholder": "Nazwa profilu (np. Mój E-Commerce Stack)",
        "modal.profiles.desc_placeholder": "Krótki opis zestawu narzędzi...",
        "modal.profiles.save_btn": "Zapisz profil",
        "modal.profiles.delete_confirm": "Czy na pewno chcesz usunąć ten profil?",
        "modal.profiles.loc_project": "w projekcie",
        "modal.profiles.loc_global": "globalnie",

        // Modal: Skill Editor
        "modal.editor.title": "📝 Edycja Skilla: ",
        "modal.editor.repo": "Repozytorium:",
        "modal.editor.path": "Ścieżka: {path}",
        "modal.editor.copy_btn": "📋 Kopiuj",
        "modal.editor.copied": "✅ Skopiowano!",
        "modal.editor.copy_title": "Kopiuj pełną ścieżkę do schowka",
        "modal.editor.chars": "{count} znaków",
        "modal.editor.cancel": "Anuluj",
        "modal.editor.save": "💾 Zapisz zmiany",
        "modal.editor.saving": "Zapisywanie...",
        "modal.editor.saved": "✅ Zapisano!",
        "modal.editor.placeholder": "Treść instrukcji pliku SKILL.md...",

        // Modal: Folder Picker
        "modal.picker.title": "Wybierz Folder Projektu",
        "modal.picker.up_btn": "W górę",
        "modal.picker.up_title": "Przejdź do folderu nadrzędnego",
        "modal.picker.path_placeholder": "Wpisz lub wklej ścieżkę...",
        "modal.picker.go_btn": "Idź ➔",
        "modal.picker.filter_placeholder": "Filtruj foldery na liście...",
        "modal.picker.selected_label": "Wybrany katalog:",
        "modal.picker.no_selection": "Brak wyboru",
        "modal.picker.cancel": "Anuluj",
        "modal.picker.confirm": "✅ Wybierz ten folder",
        "modal.picker.no_subdirs": "Brak podfolderów w tym katalogu.",
        "modal.picker.loading": "Ładowanie katalogu...",

        // Modal: Vulnerability
        "modal.vuln.title": "🛡️ Raport Bezpieczeństwa: {name}",
        "modal.vuln.desc": "Szczegółowa analiza bezpieczeństwa skilla, wykrytych wzorców ryzyka, komend powłoki oraz podatności kodu.",
        "modal.vuln.trust_score": "Trust Score",
        "modal.vuln.risk_level": "Poziom Ryzyka",
        "modal.vuln.issues_count": "Wykryte Zagrożenia",
        "modal.vuln.risk_high": "🔴 Krytyczne / Podatności",
        "modal.vuln.risk_caution": "🟡 Podwyższona Ostrożność",
        "modal.vuln.risk_safe": "🟢 Bezpieczny",
        "modal.vuln.sec_vulnerabilities": "Podatności Kodu & Snyk ({count})",
        "modal.vuln.sec_patterns": "Wykryte Niebezpieczne Elementy & Wzorce ({count})",
        "modal.vuln.sec_clean_title": "Brak wykrytych zagrożeń",
        "modal.vuln.sec_clean_desc": "Skill przeszedł pomyślnie audyt bezpieczeństwa – nie zawiera destrukcyjnych komend powłoki, prób Prompt Injection ani znanych podatności.",
        "modal.vuln.advice_title": "Zalecenia i Środki Ostrożności:",
        "modal.vuln.advice_high": "⚠️ Ten skill zawiera destrukcyjne polecenia powłoki, próby ominięcia reguł lub znane luki w kodzie. Zalecamy instalację w izolowanym projekcie zamiast globalnie oraz dokładne zweryfikowanie instrukcji w pliku SKILL.md przed uruchomieniem.",
        "modal.vuln.advice_caution": "⚡ Skill zawiera wykonywalne polecenia powłoki (bash/powershell) lub instalację pakietów. Agent AI może uruchamiać komendy w Twoim terminalu – zaleca się zatwierdzanie wykonywania poleceń.",
        "modal.vuln.advice_safe": "✅ Skill zawiera wyłącznie czyste instrukcje promptowe i nie wymaga specjalnych uprawnień systemowych.",

        // Dialogs & Confirmations
        "dialog.confirm_title": "Potwierdzenie",
        "dialog.info_title": "Informacja",
        "dialog.success_title": "Sukces",
        "dialog.error_title": "Błąd",
        "dialog.warning_title": "Ostrzeżenie",
        "dialog.ok": "OK",
        "dialog.cancel": "Anuluj",
        "dialog.uninstall_confirm_title": "Potwierdź deinstalację",
        "dialog.uninstall_confirm_msg": "Czy na pewno chcesz odinstalować umiejętność '{name}' {location} z systemu {system}?",
        "dialog.uninstall_loc_title": "Lokalizacja deinstalacji",
        "dialog.uninstall_loc_msg": "Umiejętność '{name}' jest zainstalowana zarówno w projekcie jak i globalnie. Skąd chcesz ją usunąć?",
        "dialog.from_project": "Z projektu",
        "dialog.from_global": "Globalnie",
        "dialog.install_loc_title": "Wybór lokalizacji instalacji",
        "dialog.install_loc_msg": "Gdzie chcesz zainstalować umiejętność '{name}'?\n\n- W projekcie: {folder}\n- Globalnie: domyślny folder systemu",
        "dialog.in_project": "W projekcie",
        "dialog.globally": "Globalnie",
        "dialog.conflict_title": "Konflikt nazwy umiejętności",
        "dialog.conflict_msg": "W systemie jest już zainstalowana umiejętność o nazwie '{name}' pochodząca z repozytorium '{repo}'.\n\nCzy chcesz ją zastąpić wersją z '{newRepo}'?",
        "dialog.replace_version": "Zastąp wersję",
        "dialog.batch_uninstall_title": "Masowa deinstalacja skilli",
        "dialog.batch_uninstall_msg": "Czy na pewno chcesz odinstalować {count} zaznaczonych umiejętności z aktywnego systemu ({system})?",
        "dialog.batch_uninstall_ok": "Odinstaluj wszystkie zaznaczone",
        "dialog.project_set": "Aktywny projekt lokalny: {path}",
        "dialog.project_cleared": "Wyczyszczono ścieżkę projektu. Aktywowano kontekst instalacji globalnej.",

        // Toasts
        "toast.rule_enabled": "Reguła włączona: {rule}",
        "toast.rule_disabled": "Reguła wyłączona: {rule}",
        "toast.profile_saving": "Rozpoczęto instalację pakietu skilli...",
        "toast.profile_installed": "✅ Zainstalowano {count} skilli z profilu!",
        "toast.profile_deleted": "Profil został usunięty.",
        "toast.profile_saved": "Zapisano profil '{name}' z {count} skillami!",
        "toast.skill_created": "✅ Skill '{name}' został utworzony i zarejestrowany!",
        "toast.skill_installed": "Pomyślnie zainstalowano umiejętność '{name}' {location}.",
        "toast.skill_uninstalled": "Pomyślnie odinstalowano umiejętność '{name}'.",
        "toast.skill_saved": "Pomyślnie zapisano zmiany w pliku SKILL.md dla '{name}'.",
        "toast.batch_progress": "Masowa deinstalacja...",
        "toast.batch_done": "Pomyślnie odinstalowano {count} umiejętności.",

        // Global Onboarding & Badges
        "modal.global_onboard.title": "🌐 Konfiguracja Globalnych Skilli",
        "modal.global_onboard.subtitle": "Wykryto brak wybranego projektu lokalnego (Widok globalny)",
        "modal.global_onboard.desc": "Menedżer działa w trybie globalnym dla wybranego agenta AI (<strong id=\"onboarding-active-system-name\">Google Antigravity</strong>). Aby przeglądarka mogła wyświetlić Twoje zainstalowane skille i zarządzać nimi bez backendu, wskaż swój folder globalny na dysku:",
        "modal.global_onboard.default_paths_title": "Domyślne lokalizacje w systemie:",
        "modal.global_onboard.skip_btn": "Pomiń / Użyj widoku serwera",
        "modal.global_onboard.use_default_btn": "⚡ Użyj domyślnej ścieżki",
        "modal.global_onboard.select_btn": "📁 Wskaż folder globalny",
        "modal.global_onboard.default_found_msg": "Wykryto i aktywowano domyślny folder {sys} na dysku:\n{path}\nZnaleziono zainstalowanych umiejętności: {count}.",
        "modal.global_onboard.default_not_found_title": "Folder nie istnieje",
        "modal.global_onboard.default_not_found_desc": "Domyślny folder dla agenta {sys} nie istnieje na dysku ({path}).\nCzy chcesz go teraz utworzyć?",
        "modal.global_onboard.create_default_btn": "Utwórz folder",
        "modal.global_onboard.created_success": "Pomyślnie utworzono domyślny folder globalny {sys}.",
        "global.badge_default_connected": "🌐 Globalny ({sys}): Domyślny ({count})",
        "global.badge_connected": "🌐 Globalny ({sys}): Połączono",
        "global.badge_not_connected": "⚠️ Globalny ({sys}): Brak dostępu",
        "global.badge_connect_hint": "Kliknij, aby wskazać folder skilli na dysku",
        "global.badge_manage_hint": "Kliknij, aby zmienić lub rozłączyć folder globalny",
        "global.toast_connected": "Pomyślnie połączono z globalnym folderem skilli ({count} znalezionych).",
        "global.disconnect_confirm": "Czy chcesz rozłączyć dostęp do globalnego folderu dla {sys}?"
    },

    en: {
        // App Header & Branding
        "app.title": "AgentsSkillsManager - Agent Skills Catalog",
        "brand.title": "AgentsSkillsManager",
        "network.online": "Online",
        "network.online.title": "Connected to network (GitHub API active)",
        "network.offline": "Local DB",
        "network.offline.title": "Offline mode: working with local skills database",
        "header.profiles": "📦 Profiles",
        "header.profiles.title": "Manage skill profiles and stacks",
        "header.new_skill": "➕ New Skill",
        "header.new_skill.title": "Create a new custom skill",
        "header.security": "🛡️ Security",
        "header.security.title": "Project rules and guardrails auditor",
        "header.repos": "📁 Repositories",
        "header.repos.title": "Manage skill repositories",

        // Project Context Selector
        "project.label": "Local project:",
        "project.placeholder": "Click 'Browse folder' to pick project on your PC...",
        "project.browse_btn": "Browse folder",
        "project.browse_btn.title": "Select local project directory",
        "project.clear_btn": "Clear",
        "project.clear_btn.title": "Clear path and switch to global context",
        "project.status_global": "Global installation",
        "project.status_project": "Project installation",

        // Search & Stats
        "search.placeholder": "Search skill by name, description or tags... (Press '/' to search)",
        "search.clear.title": "Clear search",
        "search.matched": "Matched:",
        "stats.all": "All",
        "stats.skills_count": "Showing {count} of {total}",

        // Status Tabs
        "status.label": "Status:",
        "status.all": "All",
        "status.installed": "Installed",
        "status.in_project": "In Project",
        "status.global": "Global",
        "status.not_installed": "Not Installed",
        "status.to_update": "To Update",
        "status.vulnerable": "Vulnerabilities!",
        "status.clean": "Secure",
        "status.attention_vuln": "Warning: vulnerable!",
        "status.clean_skills": "Clean skills",

        // Repo Filters & Batch Actions
        "filter.repository": "Repository:",
        "batch.select_all": "Select all",
        "batch.selected_count": "Selected: {count}",
        "batch.uninstall_btn": "Uninstall selected",

        // Help Bar
        "help.bar_title": "Tile badge & status explanations",
        "help.agy_claude": "Status indicators for Google Antigravity and Claude AI",
        "help.global": "System-wide global installation (🟢 Installed / ⚪ Not installed)",
        "help.project": "Local installation in active project (🟢 Installed / ⚪ Not installed)",
        "help.update": "A newer skill version is available in repository",
        "help.update_badge": "Update available",
        "help.custom": "Locally modified skill (automatic 3-Way Merge during update)",
        "help.custom_badge": "✏️ Custom edits",
        "help.sec_status": "Skill code security verification status",
        "help.sec_clean": "✅ Secure",
        "help.sec_vuln": "⚠️ Vulnerabilities",
        "help.stars": "Source repository GitHub star count",
        "help.stars_badge": "⭐ GitHub Stars",

        // Skill Card Actions & Badges
        "card.explore": "Explore",
        "card.explore.title": "Explore directory with skill",
        "card.download_zip": "ZIP",
        "card.download_zip_title": "Download skill ZIP archive to your computer",
        "card.edit": "Edit",
        "card.edit.title": "Edit SKILL.md instruction",
        "card.update": "Update",
        "card.update.title": "Update skill to newer version",
        "card.uninstall": "Uninstall",
        "card.uninstall.title": "Uninstall skill",
        "card.install": "Install",
        "card.install.title": "Install skill",
        "card.install_project": "+ To project",
        "card.install_project.title": "Install this skill in the active local project",
        "card.install_global": "+ Globally",
        "card.install_global.title": "Install this skill in the global environment",
        "card.uninstall_project.title": "Uninstall this skill from the active project",
        "card.uninstall_global.title": "Uninstall this skill from the global environment",
        "card.updating": "Updating...",
        "card.installing": "Installing...",
        "card.updated": "Updated!",
        "card.installed": "Installed!",
        "card.uninstalling": "Uninstalling...",
        "card.removed": "Removed!",
        "card.error": "Error!",
        "card.has_update": "Update available",
        "card.has_update.title": "Installed version: v{instVer}, available: v{availVer}",
        "card.customized": "✏️ Custom edits",
        "card.customized.title": "This skill contains your custom edits. They will be preserved via 3-Way Merge upon update.",
        "card.sec_clean": "✅ Secure",
        "card.sec_vulnerable": "⚠️ Vulnerabilities detected ({count})",
        "card.sec_vulnerable.title": "Click to view detected vulnerabilities",
        "card.source_repo": "Source repository: {repo}",
        "card.duplicate_repo": "This skill exists across multiple repos. Source: {repo}",
        "card.conflict_installed": "⚠️ Installed from: {repo}",
        "card.conflict_installed.title": "A version of this skill from repository '{repo}' is currently installed",
        "card.stars_tooltip": "GitHub stars for source repository: {count}",
        "card.indicator_yes": "Yes",
        "card.indicator_no": "No",
        "card.indicator_tooltip": "{sys} - Global: {global}{projectInfo}",
        "card.indicator_in_project": ", In project: {proj}",
        "card.trust_high_risk": "🔴 High risk ({score})",
        "card.trust_vulnerable": "🔴 Vulnerabilities: {count} ({score})",
        "card.trust_caution": "🟡 Scripts ({score})",
        "card.trust_safe": "🟢 Safe ({score})",
        "card.clean_prompt": "Clean prompt",
        "card.security_analysis": "Security analysis:\n{findings}",

        // Loading & Empty States
        "state.loading": "Loading skills database...",
        "state.syncing": "Downloading skill repositories... ({completed}/{total}: {repo})",
        "state.first_run_wait": "Downloading skill repositories from remote sources... Please wait.",
        "state.no_results": "No skills match the selected criteria.",
        "state.repo_not_downloaded_title": "Repository '{name}' has not been downloaded yet",
        "state.repo_not_downloaded_desc": "Download this repository to browse and install skills contained within it.",
        "state.load_more": "Load more skills",
        "state.load_info": "Showing {rendered} of {total}",
        "state.server_error": "❌ Error loading data from FastAPI server. Please make sure the backend is running.",

        // Modal: Repositories
        "modal.repo.title": "📁 Manage Skill Repositories",
        "modal.repo.registered": "Registered Repositories:",
        "modal.repo.update_all": "🔄 Update all",
        "modal.repo.add_title": "Add New Git Repository:",
        "modal.repo.url_label": "Repository URL (.git):",
        "modal.repo.url_placeholder": "https://github.com/.../repo.git",
        "modal.repo.name_label": "Friendly Name (optional):",
        "modal.repo.name_placeholder": "e.g. custom-agentic-skills",
        "modal.repo.submit_btn": "Clone and Add",
        "modal.repo.btn_download": "Download",
        "modal.repo.btn_downloading": "Downloading...",
        "modal.repo.btn_downloaded": "Downloaded!",
        "modal.repo.btn_update": "Update",
        "modal.repo.btn_updating": "Updating...",
        "modal.repo.btn_updated": "Updated!",
        "modal.repo.btn_remove": "Delete",
        "modal.repo.rename_title": "Rename repository",
        "modal.repo.rename_prompt": "Enter new friendly name for repository '{name}':",
        "modal.repo.delete_confirm": "Are you sure you want to remove repository '{name}' and all associated files from disk?",
        "modal.repo.status_scanning": "Scanning Snyk...",
        "modal.repo.status_clean": "✅ Scanned: Secure{time}",
        "modal.repo.status_vulnerable": "⚠️ Vulnerabilities: {skills} skills ({findings} findings){time}",
        "modal.repo.status_not_downloaded": "📥 Available to download",
        "modal.repo.status_unknown": "Status: Unknown",
        "modal.repo.open_gh": "Open repository on GitHub ({url})",
        "modal.repo.local_path": "Local path: {path}",
        "modal.repo.last_commit": "Commit:",
        "modal.repo.no_commit_info": "No commit info",
        "modal.repo.commit_tooltip": "Last commit: {hash}\nDate: {date}\nMessage: {message}",

        // Modal: Skill Crafter
        "modal.crafter.title": "➕ Skill Crafter",
        "modal.crafter.subtitle": "Craft custom procedures and agent skills with validated YAML frontmatter and structure",
        "modal.crafter.name_label": "Skill name (identifier):",
        "modal.crafter.name_placeholder": "e.g. custom-code-auditor",
        "modal.crafter.category_label": "Primary category:",
        "modal.crafter.desc_label": "Short description (YAML Frontmatter description):",
        "modal.crafter.desc_placeholder": "Single-line summary of what this skill does...",
        "modal.crafter.triggers_label": "When to use (Triggers / Keywords):",
        "modal.crafter.triggers_placeholder": "e.g. Use this skill when the user asks about...",
        "modal.crafter.instructions_label": "Markdown instructions (Rules, steps, examples):",
        "modal.crafter.instructions_placeholder": "# Execution Procedure\n1. Step one...\n2. Step two...",
        "modal.crafter.context_project": "Target location: Active project ({path})",
        "modal.crafter.context_global": "Target location: Global user environment",
        "modal.crafter.cancel_btn": "Cancel",
        "modal.crafter.submit_btn": "🚀 Create & Register Skill",

        // Modal: Guardrails
        "modal.guard.title": "🛡️ Project Guardrails (SecOps & Policies)",
        "modal.guard.subtitle": "Enforce strict security guardrails and policies for AI agents in your workspace",
        "modal.guard.context_label": "Rules context: ",
        "modal.guard.context_global": "Global user environment",
        "modal.guard.context_project": "Local project ({path})",
        "modal.guard.loading": "Loading rules...",
        "modal.guard.switch_title": "Enable or disable rule",

        // Modal: Profiles & Bundles
        "modal.profiles.title": "📦 Skill Bundles & Profiles",
        "modal.profiles.subtitle": "Instant one-click setup of complete tool stacks for your entire project",
        "modal.profiles.loading": "Loading bundles...",
        "modal.profiles.empty": "No profiles defined yet.",
        "modal.profiles.install_btn": "⚡ Install bundle ({location})",
        "modal.profiles.delete_btn": "🗑️ Delete",
        "modal.profiles.save_box_title": "💾 Save currently installed skills as a new profile",
        "modal.profiles.name_placeholder": "Profile name (e.g. My E-Commerce Stack)",
        "modal.profiles.desc_placeholder": "Short description of this toolset...",
        "modal.profiles.save_btn": "Save profile",
        "modal.profiles.delete_confirm": "Are you sure you want to delete this profile?",
        "modal.profiles.loc_project": "in project",
        "modal.profiles.loc_global": "globally",

        // Modal: Skill Editor
        "modal.editor.title": "📝 Edit Skill: ",
        "modal.editor.repo": "Repository:",
        "modal.editor.path": "Path: {path}",
        "modal.editor.copy_btn": "📋 Copy",
        "modal.editor.copied": "✅ Copied!",
        "modal.editor.copy_title": "Copy full path to clipboard",
        "modal.editor.chars": "{count} characters",
        "modal.editor.cancel": "Cancel",
        "modal.editor.save": "💾 Save changes",
        "modal.editor.saving": "Saving...",
        "modal.editor.saved": "✅ Saved!",
        "modal.editor.placeholder": "SKILL.md file markdown contents...",

        // Modal: Folder Picker
        "modal.picker.title": "Select Project Folder",
        "modal.picker.up_btn": "Up",
        "modal.picker.up_title": "Go to parent folder",
        "modal.picker.path_placeholder": "Type or paste path...",
        "modal.picker.go_btn": "Go ➔",
        "modal.picker.filter_placeholder": "Filter folders in list...",
        "modal.picker.selected_label": "Selected folder:",
        "modal.picker.no_selection": "No selection",
        "modal.picker.cancel": "Cancel",
        "modal.picker.confirm": "✅ Select this folder",
        "modal.picker.no_subdirs": "No subfolders in this directory.",
        "modal.picker.loading": "Loading directory...",

        // Modal: Vulnerability
        "modal.vuln.title": "🛡️ Security Audit Report: {name}",
        "modal.vuln.desc": "Detailed security analysis of the skill, detected risk patterns, shell commands, and code vulnerabilities.",
        "modal.vuln.trust_score": "Trust Score",
        "modal.vuln.risk_level": "Risk Level",
        "modal.vuln.issues_count": "Detected Issues",
        "modal.vuln.risk_high": "🔴 Critical / Vulnerabilities",
        "modal.vuln.risk_caution": "🟡 Elevated Caution",
        "modal.vuln.risk_safe": "🟢 Secure",
        "modal.vuln.sec_vulnerabilities": "Code Vulnerabilities & Snyk ({count})",
        "modal.vuln.sec_patterns": "Detected Dangerous Elements & Patterns ({count})",
        "modal.vuln.sec_clean_title": "No security threats detected",
        "modal.vuln.sec_clean_desc": "This skill passed the security audit – it does not contain destructive shell commands, prompt injections, or known vulnerabilities.",
        "modal.vuln.advice_title": "Security Guidance & Recommendations:",
        "modal.vuln.advice_high": "⚠️ This skill contains destructive shell commands, rule bypass attempts, or known code vulnerabilities. If you choose to install it, we recommend installing in an isolated project rather than globally, and reviewing the SKILL.md file carefully before execution.",
        "modal.vuln.advice_caution": "⚡ This skill contains executable shell commands (bash/powershell) or package installations. The AI agent may execute terminal commands – command confirmation is recommended.",
        "modal.vuln.advice_safe": "✅ This skill contains clean prompt instructions only and does not require elevated system privileges.",

        // Dialogs & Confirmations
        "dialog.confirm_title": "Confirmation",
        "dialog.info_title": "Information",
        "dialog.success_title": "Success",
        "dialog.error_title": "Error",
        "dialog.warning_title": "Warning",
        "dialog.ok": "OK",
        "dialog.cancel": "Cancel",
        "dialog.uninstall_confirm_title": "Confirm Uninstall",
        "dialog.uninstall_confirm_msg": "Are you sure you want to uninstall skill '{name}' {location} from {system}?",
        "dialog.uninstall_loc_title": "Uninstall Location",
        "dialog.uninstall_loc_msg": "Skill '{name}' is installed both in project and globally. Where would you like to uninstall it from?",
        "dialog.from_project": "From project",
        "dialog.from_global": "Globally",
        "dialog.install_loc_title": "Select Install Location",
        "dialog.install_loc_msg": "Where would you like to install skill '{name}'?\n\n- In project: {folder}\n- Globally: default system folder",
        "dialog.in_project": "In project",
        "dialog.globally": "Globally",
        "dialog.conflict_title": "Skill Name Conflict",
        "dialog.conflict_msg": "Skill '{name}' from repository '{repo}' is already installed.\n\nDo you want to replace it with the version from '{newRepo}'?",
        "dialog.replace_version": "Replace version",
        "dialog.batch_uninstall_title": "Batch Skill Uninstall",
        "dialog.batch_uninstall_msg": "Are you sure you want to uninstall {count} selected skills from {system}?",
        "dialog.batch_uninstall_ok": "Uninstall all selected",
        "dialog.project_set": "Active local project: {path}",
        "dialog.project_cleared": "Project path cleared. Global installation context active.",

        // Toasts
        "toast.rule_enabled": "Rule enabled: {rule}",
        "toast.rule_disabled": "Rule disabled: {rule}",
        "toast.profile_saving": "Installing skill bundle...",
        "toast.profile_installed": "✅ Installed {count} skills from profile!",
        "toast.profile_deleted": "Profile was deleted.",
        "toast.profile_saved": "Saved profile '{name}' with {count} skills!",
        "toast.skill_created": "✅ Skill '{name}' created and registered successfully!",
        "toast.skill_installed": "Successfully installed skill '{name}' {location}.",
        "toast.skill_uninstalled": "Successfully uninstalled skill '{name}'.",
        "toast.skill_saved": "Successfully saved SKILL.md for '{name}'.",
        "toast.batch_progress": "Batch uninstalling...",
        "toast.batch_done": "Successfully uninstalled {count} skills.",

        // Global Onboarding & Badges
        "modal.global_onboard.title": "🌐 Global Skills Configuration",
        "modal.global_onboard.subtitle": "No local project selected (Global View)",
        "modal.global_onboard.desc": "The manager is running in global mode for the selected AI agent (<strong id=\"onboarding-active-system-name\">Google Antigravity</strong>). To allow the browser to display and manage your installed skills without a backend, select your global folder on disk:",
        "modal.global_onboard.default_paths_title": "Default system locations:",
        "modal.global_onboard.skip_btn": "Skip / Use server view",
        "modal.global_onboard.use_default_btn": "⚡ Use default path",
        "modal.global_onboard.select_btn": "📁 Select global folder",
        "modal.global_onboard.default_found_msg": "Detected and activated default {sys} folder on disk:\n{path}\nFound installed skills: {count}.",
        "modal.global_onboard.default_not_found_title": "Folder does not exist",
        "modal.global_onboard.default_not_found_desc": "The default folder for agent {sys} does not exist on disk ({path}).\nDo you want to create it now?",
        "modal.global_onboard.create_default_btn": "Create folder",
        "modal.global_onboard.created_success": "Successfully created default global {sys} folder.",
        "global.badge_default_connected": "🌐 Global ({sys}): Default ({count})",
        "global.badge_connected": "🌐 Global ({sys}): Connected",
        "global.badge_not_connected": "⚠️ Global ({sys}): No access",
        "global.badge_connect_hint": "Click to select skills folder on disk",
        "global.badge_manage_hint": "Click to change or disconnect global folder",
        "global.toast_connected": "Successfully connected to global skills folder ({count} found).",
        "global.disconnect_confirm": "Do you want to disconnect global folder access for {sys}?"
    }
};

/**
 * Detect default language based on saved user preference or browser language.
 * Polish (pl, pl-PL) defaults to 'pl', any other language defaults to 'en'.
 */
function detectDefaultLanguage() {
    const saved = localStorage.getItem('catalog_lang');
    if (saved === 'pl' || saved === 'en') {
        return saved;
    }
    const navLang = (navigator.language || navigator.userLanguage || '').toLowerCase();
    return navLang.startsWith('pl') ? 'pl' : 'en';
}

let currentLanguage = detectDefaultLanguage();

/**
 * Helper to get translated string for current language.
 * Replaces parameters formatted as {paramName}.
 */
function t(key, params = {}) {
    const langDict = TRANSLATIONS[currentLanguage] || TRANSLATIONS.pl;
    let text = langDict[key];
    if (text === undefined) {
        // Fallback to Polish
        text = TRANSLATIONS.pl[key];
    }
    if (text === undefined) {
        return key;
    }
    if (params && typeof params === 'object') {
        Object.keys(params).forEach(p => {
            text = text.replace(new RegExp(`\\{${p}\\}`, 'g'), params[p]);
        });
    }
    return text;
}

/**
 * Translates a category name based on the current language.
 */
function tCategory(catName) {
    if (!catName) return catName;
    const cat = CATEGORY_TRANSLATIONS[catName];
    if (cat && cat[currentLanguage]) {
        return cat[currentLanguage];
    }
    return catName;
}

/**
 * Apply translations to all DOM elements with data-i18n attributes.
 */
function updateStaticTranslations() {
    if (document.documentElement) {
        document.documentElement.lang = currentLanguage;
    }
    document.title = t('app.title');

    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (key) {
            el.textContent = t(key);
        }
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const key = el.getAttribute('data-i18n-placeholder');
        if (key) {
            el.placeholder = t(key);
        }
    });

    document.querySelectorAll('[data-i18n-title]').forEach(el => {
        const key = el.getAttribute('data-i18n-title');
        if (key) {
            el.title = t(key);
        }
    });

    // Update active class on language switcher buttons
    const btnPl = document.getElementById('lang-btn-pl');
    const btnEn = document.getElementById('lang-btn-en');
    if (btnPl && btnEn) {
        btnPl.classList.toggle('active', currentLanguage === 'pl');
        btnPl.setAttribute('aria-selected', currentLanguage === 'pl' ? 'true' : 'false');
        btnEn.classList.toggle('active', currentLanguage === 'en');
        btnEn.setAttribute('aria-selected', currentLanguage === 'en' ? 'true' : 'false');
    }
}

/**
 * Switch language explicitly (called by user clicking PL/EN toggle).
 */
function setLanguage(lang) {
    if (lang !== 'pl' && lang !== 'en') return;
    currentLanguage = lang;
    localStorage.setItem('catalog_lang', lang);
    updateStaticTranslations();

    // Trigger re-rendering of dynamic UI components if app is initialized
    if (typeof updateNetworkStatus === 'function') updateNetworkStatus();
    if (typeof renderStats === 'function') renderStats();
    if (typeof renderFilters === 'function') renderFilters();
    if (typeof renderRepoFilters === 'function') renderRepoFilters();
    if (typeof updateStatusFilterCounts === 'function') updateStatusFilterCounts();
    if (typeof filterSkills === 'function') filterSkills();
    
    // Update active project badge label if projectPath exists
    const projDot = document.getElementById('project-status-text');
    if (projDot) {
        const pPath = typeof projectPath !== 'undefined' ? projectPath : '';
        projDot.textContent = pPath ? t('project.status_project') : t('project.status_global');
    }
}

function getCurrentLanguage() {
    return currentLanguage;
}

// Export functions to global window scope
window.TRANSLATIONS = TRANSLATIONS;
window.CATEGORY_TRANSLATIONS = CATEGORY_TRANSLATIONS;
window.currentLanguage = currentLanguage;
window.getCurrentLanguage = getCurrentLanguage;
window.t = t;
window.tCategory = tCategory;
window.setLanguage = setLanguage;
window.updateStaticTranslations = updateStaticTranslations;

// Auto-run static translation as soon as DOM loads
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', updateStaticTranslations);
} else {
    updateStaticTranslations();
}

