import base64
import io
import statistics
from typing import Any

from PIL import (
    Image,
    ImageChops,
    ImageFilter,
    ImageOps,
    ImageStat,
)


GRID_ROWS = 4
GRID_COLUMNS = 4
HEATMAP_MAX_SIZE = (1200, 1200)


def _regional_bounds(
    width: int,
    height: int,
    rows: int = GRID_ROWS,
    columns: int = GRID_COLUMNS,
):
    """Yield non-empty image regions with one-based row and column numbers."""
    for row in range(rows):
        for column in range(columns):
            left = column * width // columns
            top = row * height // rows
            right = (column + 1) * width // columns
            bottom = (row + 1) * height // rows

            if right > left and bottom > top:
                yield row, column, (left, top, right, bottom)


def _create_heatmap(
    grayscale: Image.Image,
    black: str,
    white: str,
    gamma: float = 1.0,
    cutoff: float = 1,
) -> str:
    """Create a contrast-adjusted PNG heatmap and return it as a data URL."""
    if gamma <= 0:
        raise ValueError("Heatmap gamma must be greater than zero.")

    normalized = ImageOps.autocontrast(grayscale, cutoff=cutoff)

    if gamma != 1.0:
        normalized = normalized.point(
            lambda value: round(255 * ((value / 255) ** gamma))
        )

    heatmap = ImageOps.colorize(
        normalized,
        black=black,
        white=white,
    )

    heatmap.thumbnail(HEATMAP_MAX_SIZE)

    buffer = io.BytesIO()
    heatmap.save(buffer, format="PNG", optimize=True)

    encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
    return f"data:image/png;base64,{encoded}"


def _regional_variation(values: list[float]) -> float:
    if len(values) < 2:
        return 0.0

    return round(statistics.pstdev(values), 2)


def analyze_error_level(image: Image.Image) -> dict[str, Any]:
    """
    Perform exploratory JPEG Error Level Analysis.

    ELA is not a reliable standalone manipulation detector.
    It is intentionally unavailable for non-JPEG source images.
    """
    if image.format != "JPEG":
        return {
            "status": "NOT_AVAILABLE",
            "reason": (
                "Error Level Analysis is designed for JPEG images. "
                "This image uses a different encoding format."
            ),
            "limitations": [
                "ELA is not applied to non-JPEG images.",
                "Converting another image format to JPEG does not make ELA reliable.",
            ],
        }

    buffer = io.BytesIO()

    image.convert("RGB").save(
        buffer,
        format="JPEG",
        quality=90,
        optimize=False,
    )

    buffer.seek(0)

    with Image.open(buffer) as recompressed:
        original = image.convert("RGB")
        recompressed_image = recompressed.convert("RGB")

        difference = ImageChops.difference(
            original,
            recompressed_image,
        )

        difference_stats = ImageStat.Stat(difference)

        mean_difference = round(
            sum(difference_stats.mean) / 3,
            2,
        )

        maximum_difference = round(
            max(
                difference_stats.extrema[channel][1]
                for channel in range(3)
            ),
            2,
        )

        grayscale = difference.convert("L")
        width, height = original.size
        regions = []

        for row, column, bounds in _regional_bounds(width, height):
            region = grayscale.crop(bounds)
            region_stats = ImageStat.Stat(region)

            regions.append(
                {
                    "row": row + 1,
                    "column": column + 1,
                    "meanDifference": round(region_stats.mean[0], 2),
                    "maximumDifference": region_stats.extrema[0][1],
                }
            )

        regional_values = [
            region["meanDifference"]
            for region in regions
        ]

        regional_variation = _regional_variation(regional_values)

        heatmap_data_url = _create_heatmap(
            grayscale,
            black="#101827",
            white="#ff3b30",
        )

        return {
            "status": "ANALYZED",
            "method": "JPEG_RECOMPRESSION_DIFFERENCE",
            "recompressionQuality": 90,
            "meanDifference": mean_difference,
            "maximumDifference": maximum_difference,
            "regionalVariation": regional_variation,
            "gridRows": GRID_ROWS,
            "gridColumns": GRID_COLUMNS,
            "regions": regions,
            "heatmapDataUrl": heatmap_data_url,
            "limitations": [
                "ELA differences do not prove image manipulation.",
                "Repeated JPEG compression can create uneven error patterns.",
                "Image content, texture, edges, and original quality affect ELA results.",
                "ELA is most useful when the original image is believed to be a directly saved JPEG.",
                "The heatmap is contrast-amplified and is not a calibrated probability of manipulation.",
            ],
        }


def analyze_noise_consistency(image: Image.Image) -> dict[str, Any]:
    """
    Measure regional high-frequency residuals.

    This method can be applied to supported image formats.
    Results are exploratory measurements, not proof of manipulation.
    """
    grayscale = image.convert("L")

    filtered = grayscale.filter(
        ImageFilter.MedianFilter(size=3)
    )

    residual = ImageChops.difference(
        grayscale,
        filtered,
    )

    width, height = grayscale.size
    regions = []

    for row, column, bounds in _regional_bounds(width, height):
        region = residual.crop(bounds)
        stats = ImageStat.Stat(region)

        regions.append(
            {
                "row": row + 1,
                "column": column + 1,
                "meanResidual": round(stats.mean[0], 2),
                "residualVariation": round(stats.stddev[0], 2),
            }
        )

    values = [
        region["meanResidual"]
        for region in regions
    ]

    overall_stats = ImageStat.Stat(residual)

    heatmap_data_url = _create_heatmap(
        residual,
        black="#26364f",
        white="#3b82f6",
        gamma=0.55,
        cutoff=0,
    )

    return {
        "status": "ANALYZED",
        "method": "MEDIAN_FILTER_HIGH_FREQUENCY_RESIDUAL",
        "gridRows": GRID_ROWS,
        "gridColumns": GRID_COLUMNS,
        "overallMeanResidual": round(overall_stats.mean[0], 2),
        "regionalVariation": _regional_variation(values),
        "regions": regions,
        "heatmapDataUrl": heatmap_data_url,
        "limitations": [
            "High-frequency residuals are not proof of image manipulation.",
            "Text, edges, textures, scanning, and camera noise affect measurements.",
            "Different image-processing operations can change residual patterns.",
            "Regional differences require contextual interpretation.",
            "The heatmap visualizes relative residual intensity, not manipulation probability.",
        ],
    }


def analyze_edge_texture_consistency(
    image: Image.Image,
) -> dict[str, Any]:
    """
    Measure regional edge intensity and texture variation.

    This method can be applied to supported image formats.
    """
    grayscale = image.convert("L")

    edge_image = grayscale.filter(
        ImageFilter.FIND_EDGES
    )

    width, height = grayscale.size
    regions = []

    for row, column, bounds in _regional_bounds(width, height):
        original_region = grayscale.crop(bounds)
        edge_region = edge_image.crop(bounds)

        texture_stats = ImageStat.Stat(original_region)
        edge_stats = ImageStat.Stat(edge_region)

        regions.append(
            {
                "row": row + 1,
                "column": column + 1,
                "textureVariation": round(
                    texture_stats.stddev[0],
                    2,
                ),
                "edgeIntensity": round(
                    edge_stats.mean[0],
                    2,
                ),
            }
        )

    edge_values = [
        region["edgeIntensity"]
        for region in regions
    ]

    texture_values = [
        region["textureVariation"]
        for region in regions
    ]

    overall_edge_stats = ImageStat.Stat(edge_image)
    overall_texture_stats = ImageStat.Stat(grayscale)

    heatmap_data_url = _create_heatmap(
        edge_image,
        black="#26364f",
        white="#a855f7",
        gamma=0.7,
        cutoff=0,
    )

    return {
        "status": "ANALYZED",
        "method": "REGIONAL_EDGE_AND_TEXTURE_MEASUREMENT",
        "gridRows": GRID_ROWS,
        "gridColumns": GRID_COLUMNS,
        "overallEdgeIntensity": round(
            overall_edge_stats.mean[0],
            2,
        ),
        "overallTextureVariation": round(
            overall_texture_stats.stddev[0],
            2,
        ),
        "edgeIntensityVariation": _regional_variation(edge_values),
        "textureVariationAcrossRegions": _regional_variation(
            texture_values
        ),
        "regions": regions,
        "heatmapDataUrl": heatmap_data_url,
        "limitations": [
            "Edge intensity and texture variation are not proof of image manipulation.",
            "Text, objects, natural textures, and image resolution affect edge measurements.",
            "Lighting and compression can change texture measurements.",
            "Different image regions naturally contain different amounts of detail.",
            "The heatmap visualizes edge intensity, not manipulation probability.",
        ],
    }


def analyze_visual_evidence(
    image_bytes: bytes,
) -> dict[str, Any]:
    """
    Extract descriptive visual evidence from an image.

    These measurements are exploratory indicators only.
    They do not establish whether an image is authentic or manipulated.
    """
    with Image.open(io.BytesIO(image_bytes)) as original:
        image_format = original.format
        width, height = original.size
        original_mode = original.mode

        image = original.convert("RGB")
        grayscale = image.convert("L")

        overall_stats = ImageStat.Stat(image)
        grayscale_stats = ImageStat.Stat(grayscale)

        brightness = round(grayscale_stats.mean[0], 2)
        contrast = round(grayscale_stats.stddev[0], 2)

        channel_means = {
            "red": round(overall_stats.mean[0], 2),
            "green": round(overall_stats.mean[1], 2),
            "blue": round(overall_stats.mean[2], 2),
        }

        edge_image = grayscale.filter(
            ImageFilter.FIND_EDGES
        )

        edge_stats = ImageStat.Stat(edge_image)
        edge_intensity = round(edge_stats.mean[0], 2)

        tile_results = []

        for row, column, bounds in _regional_bounds(
            width,
            height,
        ):
            region = grayscale.crop(bounds)
            region_stats = ImageStat.Stat(region)

            tile_results.append(
                {
                    "row": row + 1,
                    "column": column + 1,
                    "brightness": round(region_stats.mean[0], 2),
                    "contrast": round(region_stats.stddev[0], 2),
                }
            )

        regional_contrasts = [
            tile["contrast"]
            for tile in tile_results
        ]

        regional_contrast_variation = _regional_variation(
            regional_contrasts
        )

        compression = {
            "encodingFormat": image_format,
            "jpegQuantizationTablesAvailable": False,
            "jpegQuantizationTableCount": 0,
        }

        if image_format == "JPEG":
            quantization = getattr(
                original,
                "quantization",
                None,
            )

            if quantization:
                compression["jpegQuantizationTablesAvailable"] = True
                compression["jpegQuantizationTableCount"] = len(
                    quantization
                )

        findings = []

        if (
            image_format == "JPEG"
            and not compression["jpegQuantizationTablesAvailable"]
        ):
            findings.append(
                {
                    "severity": "info",
                    "code": "JPEG_COMPRESSION_DATA_UNAVAILABLE",
                    "message": (
                        "JPEG quantization information was not available "
                        "for this image."
                    ),
                }
            )

        if regional_contrast_variation > 25:
            findings.append(
                {
                    "severity": "info",
                    "code": "REGIONAL_CONTRAST_VARIATION",
                    "message": (
                        "Noticeable contrast variation exists between "
                        "image regions. This can occur naturally due to "
                        "lighting, shadows, backgrounds, or image content."
                    ),
                }
            )

        ela = analyze_error_level(original)
        noise_analysis = analyze_noise_consistency(image)
        edge_texture_analysis = analyze_edge_texture_consistency(image)

        return {
            "status": "ANALYZED",
            "imageProperties": {
                "format": image_format,
                "width": width,
                "height": height,
                "colorMode": original_mode,
                "brightness": brightness,
                "contrast": contrast,
                "channelMeans": channel_means,
                "edgeIntensity": edge_intensity,
            },
            "compressionAnalysis": compression,
            "regionalAnalysis": {
                "gridRows": GRID_ROWS,
                "gridColumns": GRID_COLUMNS,
                "regions": tile_results,
                "contrastVariation": regional_contrast_variation,
            },
            "errorLevelAnalysis": ela,
            "noiseAnalysis": noise_analysis,
            "edgeTextureAnalysis": edge_texture_analysis,
            "findings": findings,
            "limitations": [
                "Regional contrast variation is not proof of image manipulation.",
                "Lighting, shadows, textures, and natural image content affect regional measurements.",
                "Compression metadata may be removed or changed by image-processing software.",
                "Reliable manipulation detection requires additional forensic techniques and contextual evidence.",
                "Error Level Analysis is an exploratory indicator and cannot independently establish authenticity.",
                "Noise and edge heatmaps show image measurements, not confirmed manipulated regions.",
            ],
        }
