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


def analyze_error_level(image: Image.Image) -> dict[str, Any]:
    """
    Perform exploratory Error Level Analysis on JPEG images.
    ELA differences are not proof of image manipulation.
    """
    if image.format != "JPEG":
        return {
            "status": "NOT_AVAILABLE",
            "reason": "Error Level Analysis currently supports JPEG images only.",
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

        max_difference = round(
            max(difference_stats.extrema[channel][1] for channel in range(3)),
            2,
        )

        grayscale = difference.convert("L")

        grid_rows = 4
        grid_columns = 4

        width, height = original.size
        tile_width = max(1, width // grid_columns)
        tile_height = max(1, height // grid_rows)

        regions = []

        for row in range(grid_rows):
            for column in range(grid_columns):
                left = column * tile_width
                top = row * tile_height

                right = (
                    width
                    if column == grid_columns - 1
                    else min(width, left + tile_width)
                )

                bottom = (
                    height if row == grid_rows - 1 else min(height, top + tile_height)
                )

                region = grayscale.crop((left, top, right, bottom))

                region_stats = ImageStat.Stat(region)

                regions.append(
                    {
                        "row": row + 1,
                        "column": column + 1,
                        "meanDifference": round(region_stats.mean[0], 2),
                        "maximumDifference": region_stats.extrema[0][1],
                    }
                )

        regional_values = [region["meanDifference"] for region in regions]

        regional_variation = round(
            statistics.pstdev(regional_values) if len(regional_values) > 1 else 0.0,
            2,
        )

        # Generate a colour heatmap from amplified ELA differences.
        difference_min, difference_max = grayscale.getextrema()

        if difference_max > difference_min:
            normalized = ImageOps.autocontrast(
                grayscale,
                cutoff=1,
            )
        else:
            normalized = grayscale

        heatmap = ImageOps.colorize(
            normalized,
            black="#101827",
            white="#ff3b30",
            blackpoint=0,
            whitepoint=255,
        )

        # Limit image dimensions to keep API responses manageable.
        heatmap.thumbnail((1200, 1200))

        heatmap_buffer = io.BytesIO()

        heatmap.save(
            heatmap_buffer,
            format="PNG",
            optimize=True,
        )

        heatmap_base64 = base64.b64encode(heatmap_buffer.getvalue()).decode("ascii")

        heatmap_data_url = f"data:image/png;base64,{heatmap_base64}"

        return {
            "status": "ANALYZED",
            "method": "JPEG_RECOMPRESSION_DIFFERENCE",
            "recompressionQuality": 90,
            "meanDifference": mean_difference,
            "maximumDifference": max_difference,
            "regionalVariation": regional_variation,
            "gridRows": grid_rows,
            "gridColumns": grid_columns,
            "regions": regions,
            "heatmapDataUrl": heatmap_data_url,
            "limitations": [
                "ELA differences do not prove image manipulation.",
                "Repeated JPEG compression can create uneven error patterns.",
                "Image content, texture, edges, and original quality affect ELA results.",
                "Images converted from other formats may produce misleading ELA patterns.",
                "ELA is most useful when the original image is believed to be a directly saved JPEG.",
                "The heatmap is contrast-amplified for visualization and does not represent a calibrated probability of manipulation.",
            ],
        }


def analyze_noise_consistency(image: Image.Image) -> dict[str, Any]:
    """
    Measure regional high-frequency image residuals.

    Results are exploratory measurements, not proof of manipulation.
    """
    grayscale = image.convert("L")

    filtered = grayscale.filter(ImageFilter.MedianFilter(size=3))

    residual = ImageChops.difference(
        grayscale,
        filtered,
    )

    grid_rows = 4
    grid_columns = 4

    width, height = grayscale.size

    tile_width = max(1, width // grid_columns)
    tile_height = max(1, height // grid_rows)

    regions = []

    for row in range(grid_rows):
        for column in range(grid_columns):
            left = column * tile_width
            top = row * tile_height

            right = (
                width if column == grid_columns - 1 else min(width, left + tile_width)
            )

            bottom = height if row == grid_rows - 1 else min(height, top + tile_height)

            region = residual.crop((left, top, right, bottom))

            stats = ImageStat.Stat(region)

            regions.append(
                {
                    "row": row + 1,
                    "column": column + 1,
                    "meanResidual": round(stats.mean[0], 2),
                    "residualVariation": round(stats.stddev[0], 2),
                }
            )

    values = [region["meanResidual"] for region in regions]

    return {
        "status": "ANALYZED",
        "method": "MEDIAN_FILTER_HIGH_FREQUENCY_RESIDUAL",
        "gridRows": grid_rows,
        "gridColumns": grid_columns,
        "overallMeanResidual": round(ImageStat.Stat(residual).mean[0], 2),
        "regionalVariation": round(statistics.pstdev(values), 2),
        "regions": regions,
        "limitations": [
            "High-frequency residuals are not proof of image manipulation.",
            "Text, edges, textures, scanning and camera noise affect measurements.",
            "Different image-processing operations can change residual patterns.",
            "Regional differences require contextual interpretation.",
        ],
    }


def analyze_edge_texture_consistency(
    image: Image.Image,
) -> dict[str, Any]:
    """
    Measure regional edge intensity and texture variation.
    """
    grayscale = image.convert("L")
    edge_image = grayscale.filter(ImageFilter.FIND_EDGES)

    grid_rows = 4
    grid_columns = 4

    width, height = grayscale.size

    tile_width = max(1, width // grid_columns)
    tile_height = max(1, height // grid_rows)

    regions = []

    for row in range(grid_rows):
        for column in range(grid_columns):
            left = column * tile_width
            top = row * tile_height

            right = (
                width if column == grid_columns - 1 else min(width, left + tile_width)
            )

            bottom = height if row == grid_rows - 1 else min(height, top + tile_height)

            original_region = grayscale.crop((left, top, right, bottom))

            edge_region = edge_image.crop((left, top, right, bottom))

            texture_stats = ImageStat.Stat(original_region)
            edge_stats = ImageStat.Stat(edge_region)

            regions.append(
                {
                    "row": row + 1,
                    "column": column + 1,
                    "textureVariation": round(texture_stats.stddev[0], 2),
                    "edgeIntensity": round(edge_stats.mean[0], 2),
                }
            )

    edge_values = [region["edgeIntensity"] for region in regions]

    texture_values = [region["textureVariation"] for region in regions]

    return {
        "status": "ANALYZED",
        "method": "REGIONAL_EDGE_AND_TEXTURE_MEASUREMENT",
        "gridRows": grid_rows,
        "gridColumns": grid_columns,
        "overallEdgeIntensity": round(ImageStat.Stat(edge_image).mean[0], 2),
        "overallTextureVariation": round(ImageStat.Stat(grayscale).stddev[0], 2),
        "edgeIntensityVariation": round(statistics.pstdev(edge_values), 2),
        "textureVariationAcrossRegions": round(statistics.pstdev(texture_values), 2),
        "regions": regions,
        "limitations": [
            "Edge intensity and texture variation are not proof of manipulation.",
            "Text, objects, natural textures, and image resolution affect edge measurements.",
            "Lighting and compression can change texture measurements.",
            "Different image regions naturally contain different amounts of detail.",
            "Regional differences require contextual interpretation.",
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

        edge_image = grayscale.filter(ImageFilter.FIND_EDGES)
        edge_stats = ImageStat.Stat(edge_image)

        edge_intensity = round(edge_stats.mean[0], 2)

        grid_rows = 4
        grid_columns = 4

        tile_results = []

        tile_width = max(1, width // grid_columns)
        tile_height = max(1, height // grid_rows)

        for row in range(grid_rows):
            for column in range(grid_columns):

                left = column * tile_width
                top = row * tile_height

                right = (
                    width
                    if column == grid_columns - 1
                    else min(width, left + tile_width)
                )

                bottom = (
                    height if row == grid_rows - 1 else min(height, top + tile_height)
                )

                if right <= left or bottom <= top:
                    continue

                region = grayscale.crop((left, top, right, bottom))

                region_stats = ImageStat.Stat(region)

                tile_results.append(
                    {
                        "row": row + 1,
                        "column": column + 1,
                        "brightness": round(region_stats.mean[0], 2),
                        "contrast": round(region_stats.stddev[0], 2),
                    }
                )

        regional_contrasts = [tile["contrast"] for tile in tile_results]

        regional_contrast_variation = (
            round(statistics.pstdev(regional_contrasts), 2)
            if len(regional_contrasts) > 1
            else 0.0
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

                compression["jpegQuantizationTableCount"] = len(quantization)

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

        # Run all three forensic analysis methods for every image.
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
                "gridRows": grid_rows,
                "gridColumns": grid_columns,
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
            ],
        }
