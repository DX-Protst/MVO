"""Generate the source app icon. Run with Pillow installed."""
from pathlib import Path

from PIL import Image, ImageDraw


def main() -> None:
    size = 1024
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)

    draw.rounded_rectangle(
        (36, 36, size - 36, size - 36),
        radius=232,
        fill="#0B2B2A",
    )
    draw.rounded_rectangle(
        (36, 36, size - 36, size - 36),
        radius=232,
        outline="#1F4A46",
        width=8,
    )

    # Thumbnail frame.
    draw.rounded_rectangle((206, 238, 570, 582), radius=44, fill="#DFF5EF")
    draw.polygon([(352, 324), (352, 496), (492, 410)], fill="#0D9488")

    # Timeline rows, the visual identity for organised footage.
    draw.rounded_rectangle((210, 662, 610, 704), radius=21, fill="#5BC8B7")
    draw.rounded_rectangle((650, 662, 820, 704), radius=21, fill="#2A5D58")
    draw.rounded_rectangle((210, 748, 426, 790), radius=21, fill="#2A5D58")
    draw.rounded_rectangle((466, 748, 814, 790), radius=21, fill="#5BC8B7")

    # Playhead / organising line in the accent colour.
    draw.rounded_rectangle((598, 190, 624, 834), radius=13, fill="#FF8A4C")
    draw.ellipse((574, 166, 648, 240), fill="#FF8A4C")
    draw.ellipse((593, 185, 629, 221), fill="#0B2B2A")

    target = Path(__file__).resolve().parent.parent / "assets" / "app-icon.png"
    target.parent.mkdir(parents=True, exist_ok=True)
    image.save(target)
    print(target)


if __name__ == "__main__":
    main()
