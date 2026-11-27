import asyncio
import shutil
from services.osm_service import build_3d_area_world, CACHE_DIR

STAGE_PRESETS = [
    ("Serampore, West Bengal", 22.7520, 88.3420),
    ("Salt Lake Sector I, Kolkata", 22.5958, 88.4143),
    ("Shimla Mall Road (Hilly Relief)", 31.1048, 77.1734),
]

MAX_TRIES = 4
PAUSE_S = 20


async def main():
    print("Pre-warming Nivara 3D disk cache...\n")
    for name, lat, lng in STAGE_PRESETS:
        print(f"-> {name} ({lat}, {lng})")
        for attempt in range(1, MAX_TRIES + 1):
            world = await build_3d_area_world(lat=lat, lng=lng, name=name, radius_m=350.0)
            real = (
                not world.is_demo
                and world.provenance.elevation_source == "open_meteo_dem"
            )
            if real:
                print(f"   OK [{world.area_id}] bldgs={len(world.buildings)} roads={len(world.roads)}")
                break

            print(f"   Attempt {attempt}/{MAX_TRIES} not usable "
                  f"(demo={world.is_demo}, elev={world.provenance.elevation_source})")
            for w in world.provenance.warnings:
                print(f"     warning: {w}")
            # A real OSM world with synthetic elevation gets cached; remove it so we retry cleanly
            if not world.is_demo:
                shutil.rmtree(CACHE_DIR / world.area_id, ignore_errors=True)
                # also drop the in-memory copy
                from services import osm_service
                osm_service.AREA_WORLD_CACHE.pop(world.area_id, None)
            if attempt < MAX_TRIES:
                print(f"     waiting {PAUSE_S}s...")
                await asyncio.sleep(PAUSE_S)
        else:
            print(f"   FAILED: {name} was not cached.")
        print()
        await asyncio.sleep(5)  # be polite between presets

    print("Done. Cache folder:", CACHE_DIR)


if __name__ == "__main__":
    asyncio.run(main())