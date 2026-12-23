"""Check rendered bars, not just DOM controls. Requires Playwright Chromium and Pillow."""
from io import BytesIO
from itertools import groupby
from sys import argv

from PIL import Image
from playwright.sync_api import sync_playwright


def bars(page):
    image = Image.open(BytesIO(page.locator("#surface").screenshot())).convert("RGB")
    # Scan above the baseline, below the shortest bar in both fixtures.
    row = image.crop((0, 360, image.width, 361))
    mask = [g > 175 and b > 140 and r < 145 for r, g, b in row.get_flattened_data()]
    return sum(1 for active, pixels in groupby(mask) if active and len(list(pixels)) >= 5)


def click(page, name):
    button = page.get_by_role("button", name=name)
    button.wait_for()
    box = button.bounding_box()
    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for width in (320, 560):
        page = browser.new_page(viewport={"width": width, "height": 620})
        page.set_default_timeout(5000)
        page.goto(argv[1] if len(argv) > 1 else "http://localhost:8124/")
        click(page, "Ocultar valores")
        page.get_by_role("button", name="Mostrar valores").wait_for()
        assert bars(page) == 7, (width, "labels hidden")
        click(page, "Mostrar valores")
        page.get_by_role("button", name="Ocultar valores").wait_for()
        for i, label in enumerate(["Ver semana anterior", "Ver esta semana", "Ver semana anterior"]):
            button = page.get_by_role("button", name=label)
            button.wait_for()
            count = bars(page)
            assert count == 7, (width, label, count)
            if i < 2:
                click(page, label)
        print(width, "OK")
        page.close()
    browser.close()
