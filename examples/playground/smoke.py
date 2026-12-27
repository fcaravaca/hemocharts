"""Check rendered bars and sectors as well as DOM controls. Requires Playwright Chromium and Pillow."""
from io import BytesIO
from sys import argv

from PIL import Image
from playwright.sync_api import sync_playwright


def bars(page):
    image = Image.open(BytesIO(page.locator("#surface").screenshot())).convert("RGB")
    # The Blood bars are red with a halftone weave whose phase differs per bar,
    # so every column is tested over a small vertical band, not a single row.
    best = 0
    for y0 in range(250, 480, 3):
        mask = []
        for x in range(image.width):
            active = False
            for y in range(y0, min(y0 + 6, 483)):
                r, g, b = image.getpixel((x, y))
                if r > 120 and r > g + 30 and r > b + 20:
                    active = True
                    break
            mask.append(active)
        runs = 0
        start = None
        last = None
        for x, active in enumerate(mask):
            if active:
                if start is None:
                    start = x
                last = x
            elif start is not None and x - last > 6:
                if last - start >= 6:
                    runs += 1
                start = None
        if start is not None and last - start >= 6:
            runs += 1
        best = max(best, runs)
    return best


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
        click(page, "labels off")
        page.get_by_role("button", name="labels on").wait_for()
        assert bars(page) == 7, (width, "labels hidden")
        click(page, "labels on")
        page.get_by_role("button", name="labels off").wait_for()
        for i, label in enumerate(["prev week", "this week", "prev week"]):
            button = page.get_by_role("button", name=label)
            button.wait_for()
            count = bars(page)
            assert count == 7, (width, label, count)
            if i < 2:
                click(page, label)
        # Stock Blood UI draws the controls. Verify the separate chart layer
        # paints actual sectors when switching away from a rectangular chart.
        click(page, "Pie")
        chart = page.get_by_role("button", name="Pie chart", exact=True)
        chart.wait_for()
        image = Image.open(BytesIO(chart.screenshot())).convert("RGB")
        colored = sum(max(rgb) - min(rgb) > 40 for rgb in (image.get_flattened_data() if hasattr(image, "get_flattened_data") else image.getdata()))
        assert colored > 1000, (width, "missing pie sectors", colored)
        click(page, "View code")
        chart.wait_for(state="detached")
        click(page, "back to chart")
        chart.wait_for()
        print(width, "OK")
        page.close()
    browser.close()
