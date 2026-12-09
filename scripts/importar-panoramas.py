"""Baixa as nove imagens públicas verificadas e gera os arquivos do visualizador."""
import base64
import hashlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / "panoramas"

ASSETS = (
    ("01", "67a7-67b8-30d2-5153", "99d6ca74fb92feaae13ab41a3e8d8f83030b565a37899a49b38ca3fe1dd56053"),
    ("02", "67a7-67b8-30d1-e170", "6c6af00864ca6097ae1614e80230adbc4d37a9bfe97b67461f96bcf44b4920b2"),
    ("03", "67a5-755b-3384-e986", "0a1480ccdb1edb52a1e0d39a4a1ad67a70d0f7f3a5b7f40e6be723d951d94e1b"),
    ("04", "67a7-4cec-d2c8-e520", "c355e272648c55a849c6454c6e37a9b156f0ba762f401e95da29ef4aae650f79"),
    ("05", "67a7-4cec-d2c8-f149", "e69b4323e6494634bd87a41e5905aa154bf15010f02515e074dca5a74c293913"),
    ("06", "67a5-755b-3384-a146", "e2dacca237e575d0293bccabd342938748bee5c77a831ba7d203faffbf009d79"),
    ("07", "67a5-755b-3384-f157", "4703f132bd4a1661f3e18e3cfdfd4a48eed8d55d0fcd2f433d8bf8c9f0f6a704"),
    ("08", "67a5-755b-3385-2199", "85c0fb1a5300e9a7d3585da5dc99fe5bda3f73545638353ba456f208f0d6d387"),
    ("09", "67a7-4cec-d2c8-8460", "7285e28b2f9b821ac1c2b2466a74d376bd580b469525df20efb092ca33e4c6a0"),
)


def import_asset(asset):
    number, identifier, checksum = asset
    url = f"https://files.kuula.io/{identifier}/01-8000.jpg"
    with urlopen(url, timeout=45) as response:
        image = response.read(12_000_000)
    if hashlib.sha256(image).hexdigest() != checksum:
        raise ValueError(f"O arquivo da cena {number} difere da imagem validada.")
    encoded = base64.b64encode(image)
    target = DESTINATION / f"{number}.js"
    staging = target.with_suffix(".tmp")
    staging.write_bytes(b"window.heroPanorama = 'data:image/jpeg;base64," + encoded + b"';\n")
    staging.replace(target)


if __name__ == "__main__":
    DESTINATION.mkdir(exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as workers:
        list(workers.map(import_asset, ASSETS))
