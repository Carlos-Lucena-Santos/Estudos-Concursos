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
  expect(popup.locator("#my-annotations")).to_be_visible()
  assert not popup.locator("#my-annotations").evaluate("(element)=>element.open")
  popup.locator("#my-annotations > summary").click()
  expect(popup.locator("#question-attempt")).to_be_visible()
  assert popup.locator(".time-mode input").count()==2
  assert popup.locator(".inline-options").count()==2
  assert popup.locator("#timer-counter").inner_text()=="00:00:00"
  popup.locator("#review-toggle").click()
  expect(popup.locator("#review-toggle")).to_have_attribute("aria-pressed","true")
  popup.locator("[name=timeMode][value=manual]").check()
  popup.locator("[name=startedAt]").fill("2026-12-14T13:00")
  popup.locator("[name=endedAt]").fill("2026-12-14T13:25")
  popup.locator("[name=observations]").fill("Registrar minha dúvida sobre a questão.")
  popup.locator("[name=status][value=revisar]").check()
  popup.locator("[name=difficulty][value=difícil]").check()
  popup.locator("#question-attempt button[type=submit]").click()
  expect(popup.locator("#notice")).to_contain_text("salvas")
  popup.locator(".attempt-history").evaluate("(element)=>element.open=true")
  expect(popup.locator(".history-entry")).to_have_count(1)
  expect(popup.locator(".history-entry").first).to_contain_text("00:25:00")
  expect(popup.locator(".history-entry").first).to_contain_text("Registrar minha dúvida")
  popup.reload()
  expect(popup.locator("#review-toggle")).to_have_attribute("aria-pressed","true")
  popup.locator("#my-annotations > summary").click()
  popup.locator(".attempt-history").evaluate("(element)=>element.open=true")
  expect(popup.locator(".history-entry")).to_have_count(1)
  popup.locator("[name=observations]").fill("Segunda tentativa")
  popup.locator('[data-timer=start]').click()
  popup.wait_for_timeout(1050)
  popup.locator('[data-timer=pause]').click()
  expect(popup.locator("#timer-phase")).to_have_text("Pausado")
  popup.locator('[data-timer=start]').click()
  popup.wait_for_timeout(1050)
  popup.locator('[data-timer=end]').click()
  expect(popup.locator("#timer-phase")).to_have_text("Encerrado")
  popup.locator("#question-attempt button[type=submit]").click()
  expect(popup.locator(".history-entry")).to_have_count(2)
  assert popup.locator(".history-entry").first.inner_text().find("Segunda tentativa")>=0
  assert popup.locator(".question-pager a").count()>0
  popup.close()
  page.locator("#study-term").fill("assunto_inexistente_zz")
  page.locator("#study-search button").click()
  expect(page.locator(".result-item")).to_have_count(0)
  expect(page.locator("#study-results")).to_contain_text("Nenhuma questão")
  page.locator("nav").get_by_role("button",name="Desempenho").click()
  expect(page.get_by_role("button",name="Ver tentativas")).to_be_visible()
  assert not errors,errors
  browser.close()
 print("V0.5: busca e tela individual com anotação, tempo, revisão e histórico OK")
finally:
 server.terminate()
 server.wait(timeout=10)
