import { useEffect, useRef } from "react";
import maplibregl, { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import {
  DemoAreaResponse,
  FeatureImpact,
  LayerVisibility,
  SimulationResponse,
} from "../types/civicpulse";

interface MapCanvasProps {
  demoArea: DemoAreaResponse | null;
  simulation: SimulationResponse | null;
  layers: LayerVisibility;
  is3D: boolean;
  resetSignal: number;
  flyTarget: { lng: number; lat: number; zoom?: number; label?: string } | null;
  focusedImpact: FeatureImpact | null;
}

const EMPTY_FC = { type: "FeatureCollection", features: [] };

export function MapCanvas({
  demoArea,
  simulation,
  layers,
  is3D,
  resetSignal,
  flyTarget,
  focusedImpact,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const searchMarkerRef = useRef<maplibregl.Marker | null>(null);
  const activePopupRef = useRef<maplibregl.Popup | null>(null);

  // Initialize MapLibre GL map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      center: [88.342, 22.752],
      zoom: 15.2,
      pitch: 52,
      bearing: -18,
      antialias: true,
      style: {
        version: 8,
        sources: {
          "osm-raster": {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            attribution: "&copy; OpenStreetMap contributors",
          },
        },
        layers: [
          {
            id: "offline-bg",
            type: "background",
            paint: { "background-color": "#0b1220" },
          },
          {
            id: "osm-tiles",
            type: "raster",
            source: "osm-raster",
            paint: { "raster-opacity": 0.28, "raster-saturation": -0.75 },
          },
        ],
      },
    });

    map.addControl(new maplibregl.NavigationControl(), "top-right");
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Populate demo neighbourhood sources & 3D layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !demoArea) return;

    const setupDemoLayers = () => {
      if (map.getSource("demo-boundary")) return;

      map.addSource("demo-boundary", { type: "geojson", data: demoArea.boundary as any });
      map.addSource("sim-overlay", { type: "geojson", data: EMPTY_FC as any });
      map.addSource("demo-roads", { type: "geojson", data: demoArea.roads as any });
      map.addSource("demo-buildings", { type: "geojson", data: demoArea.buildings as any });
      map.addSource("demo-pois", { type: "geojson", data: demoArea.pois as any });

      // Boundary
      map.addLayer({
        id: "demo-boundary-fill",
        type: "fill",
        source: "demo-boundary",
        paint: { "fill-color": "#1e293b", "fill-opacity": 0.45 },
      });
      map.addLayer({
        id: "demo-boundary-line",
        type: "line",
        source: "demo-boundary",
        paint: {
          "line-color": "#38bdf8",
          "line-width": 2,
          "line-dasharray": [3, 2],
        },
      });

      // Step 2: Translucent simulated flood impact grid overlay
      map.addLayer({
        id: "sim-overlay-fill",
        type: "fill",
        source: "sim-overlay",
        paint: {
          "fill-color": [
            "match",
            ["get", "impact_level"],
            "low", "#38bdf8",
            "moderate", "#06b6d4",
            "high", "#f59e0b",
            "very_high", "#e11d48",
            "#1e293b",
          ],
          "fill-opacity": 0,
          "fill-opacity-transition": { duration: 750, delay: 0 },
        },
      });

      // Street network (color reacts dynamically to simulation impact_level)
      map.addLayer({
        id: "demo-roads-line",
        type: "line",
        source: "demo-roads",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": [
            "match",
            ["coalesce", ["get", "sim_impact_level"], "none"],
            "very_high", "#f43f5e",
            "high", "#f59e0b",
            "moderate", "#22d3ee",
            "#94a3b8",
          ],
          "line-width": [
            "case",
            ["boolean", ["get", "sim_flagged"], false],
            6.5,
            ["match", ["get", "road_type"], "arterial", 5, "collector", 3.5, 2.5],
          ],
        },
      });

      // 3D Extruded Buildings (highlight buildings in high/very_high zones)
      map.addLayer({
        id: "demo-buildings-3d",
        type: "fill-extrusion",
        source: "demo-buildings",
        paint: {
          "fill-extrusion-color": [
            "case",
            ["==", ["get", "sim_impact_level"], "very_high"],
            "#e11d48",
            ["==", ["get", "sim_impact_level"], "high"],
            "#f59e0b",
            [
              "match",
              ["get", "building_type"],
              "hospital", "#fb7185",
              "school", "#fbbf24",
              "shelter", "#10b981",
              "utility", "#38bdf8",
              "commercial", "#6366f1",
              "#475569",
            ],
          ],
          "fill-extrusion-height": ["get", "height"],
          "fill-extrusion-base": 0,
          "fill-extrusion-opacity": 0.92,
        },
      });

      // Points of Interest
      map.addLayer({
        id: "demo-pois-circle",
        type: "circle",
        source: "demo-pois",
        paint: {
          "circle-radius": [
            "case",
            ["boolean", ["get", "sim_flagged"], false],
            10,
            7,
          ],
          "circle-stroke-width": [
            "case",
            ["boolean", ["get", "sim_flagged"], false],
            3,
            2,
          ],
          "circle-stroke-color": [
            "case",
            ["boolean", ["get", "sim_flagged"], false],
            "#fef08a",
            "#0f172a",
          ],
          "circle-color": [
            "match",
            ["get", "category"],
            "hospital", "#f43f5e",
            "school", "#fbbf24",
            "shelter", "#34d399",
            "#38bdf8",
          ],
        },
      });

      // Interactive inspection popups
      const inspectableLayers = ["demo-buildings-3d", "demo-roads-line", "demo-pois-circle"];
      inspectableLayers.forEach((layerId) => {
        map.on("mouseenter", layerId, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", layerId, () => {
          map.getCanvas().style.cursor = "";
        });
        map.on("click", layerId, (e) => {
          const feature = e.features?.[0];
          if (!feature) return;
          const props = feature.properties || {};
          const detail =
            props.sim_reason ||
            props.note ||
            (props.building_type ? `Type: ${props.building_type} • Height: ${props.height}m` : "") ||
            (props.road_type ? `Road class: ${props.road_type}` : "");

          const simBadge =
            props.sim_impact_score !== undefined
              ? `<div class="text-[11px] font-medium text-cyan-300">Simulated impact score: ${props.sim_impact_score}/100 (${props.sim_status_label})</div>`
              : "";

          activePopupRef.current?.remove();
          activePopupRef.current = new maplibregl.Popup({ offset: 12 })
            .setLngLat(e.lngLat)
            .setHTML(
              `<div class="text-xs space-y-1 max-w-xs">
                <div class="font-semibold text-white">${props.name || "Feature"}</div>
                ${simBadge}
                <div class="text-slate-300">${detail}</div>
                <div class="text-[10px] text-amber-300">Illustrative educational simulation</div>
              </div>`
            )
            .addTo(map);
        });
      });

      map.flyTo({
        center: demoArea.center,
        zoom: demoArea.default_zoom,
        pitch: 52,
        bearing: -18,
        duration: 900,
      });
    };

    if (map.isStyleLoaded()) {
      setupDemoLayers();
    } else {
      map.once("load", setupDemoLayers);
    }
  }, [demoArea]);

  // Apply simulation overlay & enrich road/building/POI properties with impact results
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !demoArea || !map.getSource("sim-overlay")) return;

    const overlaySrc = map.getSource("sim-overlay") as GeoJSONSource;
    const roadsSrc = map.getSource("demo-roads") as GeoJSONSource;
    const buildingsSrc = map.getSource("demo-buildings") as GeoJSONSource;
    const poisSrc = map.getSource("demo-pois") as GeoJSONSource;

    if (!simulation) {
      map.setPaintProperty("sim-overlay-fill", "fill-opacity", 0);
      overlaySrc.setData(EMPTY_FC as any);
      roadsSrc.setData(demoArea.roads as any);
      buildingsSrc.setData(demoArea.buildings as any);
      poisSrc.setData(demoArea.pois as any);
      activePopupRef.current?.remove();
      return;
    }

    // Progressive reveal: reset opacity to 0, update data, then fade in smoothly
    map.setPaintProperty("sim-overlay-fill", "fill-opacity", 0);
    overlaySrc.setData(simulation.overlay as any);

    const roadMap = new Map(simulation.road_impacts.map((r) => [r.id, r]));
    const bldgMap = new Map(simulation.building_impacts.map((b) => [b.id, b]));
    const poiMap = new Map(simulation.facility_impacts.map((p) => [p.id, p]));

    const enrich = (fc: any, impactMap: Map<string, FeatureImpact>) => ({
      ...fc,
      features: fc.features.map((f: any) => {
        const imp = impactMap.get(f.id);
        return {
          ...f,
          properties: {
            ...f.properties,
            sim_impact_score: imp?.impact_score,
            sim_impact_level: imp?.impact_level ?? "none",
            sim_flagged: imp?.flagged ?? false,
            sim_status_label: imp?.status_label ?? "",
            sim_reason: imp?.reason ?? "",
          },
        };
      }),
    });

    roadsSrc.setData(enrich(demoArea.roads, roadMap));
    buildingsSrc.setData(enrich(demoArea.buildings, bldgMap));
    poisSrc.setData(enrich(demoArea.pois, poiMap));

    const timer = window.setTimeout(() => {
      if (map.getLayer("sim-overlay-fill")) {
        map.setPaintProperty("sim-overlay-fill", "fill-opacity", [
          "match",
          ["get", "impact_level"],
          "low", 0.34,
          "moderate", 0.48,
          "high", 0.62,
          "very_high", 0.74,
          0.2,
        ]);
      }
    }, 60);

    return () => window.clearTimeout(timer);
  }, [simulation, demoArea]);

  // Focus & open popup when a user clicks an item in the ResultsPanel Impact List
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusedImpact) return;

    const [lng, lat] = focusedImpact.focus_coords;
    map.flyTo({
      center: [lng, lat],
      zoom: 16.4,
      pitch: is3D ? 56 : 0,
      duration: 850,
    });

    activePopupRef.current?.remove();
    activePopupRef.current = new maplibregl.Popup({ offset: 14 })
      .setLngLat([lng, lat])
      .setHTML(
        `<div class="text-xs space-y-1 max-w-xs">
          <div class="font-semibold text-white">${focusedImpact.name}</div>
          <div class="text-[11px] font-medium text-cyan-300">
            Impact score: ${focusedImpact.impact_score}/100 • ${focusedImpact.status_label}
          </div>
          <div class="text-slate-300">${focusedImpact.reason}</div>
        </div>`
      )
      .addTo(map);
  }, [focusedImpact, is3D]);

  // Sync layer visibility toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const setVis = (id: string, visible: boolean) => {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
      }
    };

    setVis("sim-overlay-fill", layers.impactOverlay);
    setVis("demo-buildings-3d", layers.buildings3D);
    setVis("demo-roads-line", layers.roads);
    setVis("demo-pois-circle", layers.pois);
    setVis("demo-boundary-fill", layers.boundary);
    setVis("demo-boundary-line", layers.boundary);
    setVis("osm-tiles", layers.osmTiles);
  }, [layers]);

  // Sync 2D / 3D pitch toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({
      pitch: is3D ? 52 : 0,
      bearing: is3D ? -18 : 0,
      duration: 600,
    });
  }, [is3D]);

  // Reset camera to demo neighbourhood
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !demoArea || resetSignal === 0) return;
    searchMarkerRef.current?.remove();
    map.flyTo({
      center: demoArea.center,
      zoom: demoArea.default_zoom,
      pitch: is3D ? 52 : 0,
      bearing: is3D ? -18 : 0,
      duration: 800,
    });
  }, [resetSignal, demoArea, is3D]);

  // Fly to searched location
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyTarget) return;
    searchMarkerRef.current?.remove();
    searchMarkerRef.current = new maplibregl.Marker({ color: "#22d3ee" })
      .setLngLat([flyTarget.lng, flyTarget.lat])
      .addTo(map);

    map.flyTo({
      center: [flyTarget.lng, flyTarget.lat],
      zoom: flyTarget.zoom ?? 14,
      pitch: is3D ? 45 : 0,
      duration: 1000,
    });
  }, [flyTarget, is3D]);

  return <div ref={containerRef} className="flex-1 h-full w-full relative" />;
}