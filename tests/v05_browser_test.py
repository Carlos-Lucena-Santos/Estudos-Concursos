"""V0.5 Etapa 1: pesquisa, filtros, nova aba e acervo preservado."""
import subprocess
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
server=subprocess.Popen(["python3","-m","http.server","8125","--directory",str(ROOT)],
 stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for _ in range(60):
  try:
   urllib.request.urlopen("http://127.0.0.1:8125/",timeout=1)
   break
  except OSError:
   time.sleep(.1)
 else:
  raise AssertionError("Servidor HTTP indisponível")
 with sync_playwright() as p:
  browser=p.chromium.launch()
  page=browser.new_page(viewport={"width":1366,"height":768})
  errors=[]
  page.on("pageerror",lambda error: errors.append(str(error)))
  page.goto("http://127.0.0.1:8125/")
  expect(page.locator("nav button")).to_have_count(3)
  assert page.locator("nav button").all_text_contents()==["Início","Desempenho","Backup e importação"]
  expect(page.locator("#study-search")).to_be_visible()
  assert page.locator("[name=activeContest]").count()==0
  assert page.locator("[name=activeDiscipline]").count()==0
  expect(page.locator(".result-item")).to_have_count(0)
  assert page.locator("#study-filters").count()==1
  assert not page.locator("#study-filters").evaluate("(el)=>el.open")
  page.locator("#study-term").fill("matemática")
  page.locator("#study-search button").click()
  expect(page.locator(".result-item")).to_have_count(180)
  assert page.locator("#study-results img").count()==0
  page.locator("#study-filters summary").click()
  assert page.locator(".study-filter-fields select").count()==3
  page.locator("#study-exam").select_option("ifrs-2027-1|2016|1")
  expect(page.locator(".result-item")).to_have_count(10)
  first=page.locator(".result-item").first
  assert first.get_attribute("target")=="_blank"
  with page.expect_popup() as popup_event:
   first.click()
  popup=popup_event.value
  popup.wait_for_load_state()
  expect(popup.locator(".question-detail")).to_be_visible()
  expect(popup.locator(".question-image")).to_be_visible()
  assert popup.locator(".question-image").first.evaluate("(img)=>parseFloat(getComputedStyle(img).maxHeight)") <= 423
  assert page.locator(".result-item").count()==10
  popup.close()
  page.locator("#study-term").fill("assunto_inexistente_zz")
  page.locator("#study-search button").click()
  expect(page.locator(".result-item")).to_have_count(0)
  expect(page.locator("#study-results")).to_contain_text("Nenhuma questão")
  page.locator("nav").get_by_role("button",name="Desempenho").click()
  expect(page.get_by_role("button",name="Ver tentativas")).to_be_visible()
  assert not errors,errors
  browser.close()
 print("Etapa 1 V0.5: menu, pesquisa, 180 questões, filtros, popup e imagem OK")
finally:
 server.terminate()
 server.wait(timeout=10)
