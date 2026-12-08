"""Teste de navegador da V0.5: navegação hierárquica e imagens compactas."""
import subprocess
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
server = subprocess.Popen(
    ["python3", "-m", "http.server", "8125", "--directory", str(ROOT)],
    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
)
try:
    for _ in range(50):
        try:
            urllib.request.urlopen("http://127.0.0.1:8125/", timeout=1)
            break
        except OSError:
            time.sleep(.1)
    else:
        raise AssertionError("Servidor HTTP indisponível")

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1366, "height": 768})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto("http://127.0.0.1:8125/")
        page.locator("nav").get_by_role("button", name="Questões", exact=True).click()
        expect(page.locator("#question-navigation")).to_contain_text("1. Concursos")
        assert page.locator("#question-filters").count() == 0
        page.locator("[data-qcontest='ifrs-2027-1']").click()
        expect(page.locator("#question-navigation")).to_contain_text("2. Provas disponíveis")
        page.locator("[data-qexam='*']").click()
        page.locator("[data-qdiscipline='matematica']").click()
        expect(page.locator("#questions article")).to_have_count(180)
        assert page.locator("#question-status-choice").count() == 1
        assert page.locator("#question-subject-choice").count() == 1
        options = page.locator("#question-subject-choice option").count()
        assert options > 1, "Assuntos do edital não carregados"
        page.locator("#question-subject-choice").select_option(index=1)
        assert 0 < page.locator("#questions article").count() < 180
        page.locator("#question-subject-choice").select_option("")
        expect(page.locator("#questions article")).to_have_count(180)
        page.locator("#question-status-choice").select_option("resolvida")
        expect(page.locator("#questions article")).to_have_count(0)
        page.locator("#question-status-choice").select_option("")
        expect(page.locator("#questions article")).to_have_count(180)
        page.locator("[data-qexam='2016/1']").click()
        page.locator("[data-qdiscipline='matematica']").click()
        expect(page.locator("#questions article")).to_have_count(10)
        image = page.locator(".question-image").first
        expect(image).to_be_visible()
        assert float(image.evaluate("(img) => parseFloat(getComputedStyle(img).maxHeight)")) <= 423
        assert page.locator("[data-enlarge]").count() > 0
        assert not errors, errors
        browser.close()
    print("V0.5: navegação, assuntos, situação, 180 questões e imagens OK")
finally:
    server.terminate()
    server.wait(timeout=10)
