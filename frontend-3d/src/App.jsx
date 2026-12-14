import LandedPanel from './LandedPanel';
import InboundPanel from './InboundPanel';
import { useEffect, useRef, useState } from 'react';
import * as Cesium from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import './App.css';

const FEET_TO_METERS = 0.3048;

const AZ_AIRPORTS = {
  GYD: { name: 'Bakı', lat: 40.4675, lon: 50.0467 },
  NAJ: { name: 'Naxçıvan', lat: 39.1888, lon: 45.4584 },
  GAN: { name: 'Gəncə', lat: 40.7377, lon: 46.3176 },
  LLK: { name: 'Lənkəran', lat: 38.7464, lon: 48.8180 },
  GBB: { name: 'Qəbələ', lat: 40.8267, lon: 47.7125 },
  ZTU: { name: 'Zaqatala', lat: 41.5622, lon: 46.6672 },
  FZL: { name: 'Füzuli', lat: 39.5942, lon: 47.1967 },
};

const STATUS_HEX = {
  landing: '#22c55e',
  approach: '#4ade80',
  descending: '#facc15',
  inbound: '#fb923c',
  cruise: '#0ea5e9',
  ground: '#94a3b8',
};

const STATUS_COLORS = {
  landing: Cesium.Color.LIME,
  approach: Cesium.Color.LIME,
  descending: Cesium.Color.YELLOW,
  inbound: Cesium.Color.ORANGE,
  cruise: Cesium.Color.CYAN,
  ground: Cesium.Color.GRAY,
};

const STATUS_LABELS = {
  landing: 'Enir',
  approach: 'Yaxınlaşır',
  descending: 'Aşağı düşür',
  inbound: 'Gəlir',
  cruise: 'Tranzit',
  ground: 'Yerdə',
};

const iconCache = new Map();

function getAircraftIconUrl(isMilitary, status) {
  const fill = isMilitary ? '#ef4444' : STATUS_HEX[status] || '#0284c7';
  const stroke = isMilitary ? '#450a0a' : '#061526';
  const key = `${isMilitary ? 'mil' : 'civ'}:${fill}:${stroke}`;

  if (iconCache.has(key)) return iconCache.get(key);

  const svg = isMilitary
    ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
        <defs>
          <filter id="s" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="1.5" stdDeviation="1.6" flood-color="#000000" flood-opacity="0.65"/>
          </filter>
        </defs>
        <g filter="url(#s)">
          <path
            d="M32 3 L36.5 21 L57 42 L57 47 L37 41.5 L39.5 54 L48 58.5 L48 61.5 L32 58.5 L16 61.5 L16 58.5 L24.5 54 L27 41.5 L7 47 L7 42 L27.5 21 Z"
            fill="${fill}"
            stroke="${stroke}"
            stroke-width="2.4"
            stroke-linejoin="round"
          />
          <line x1="32" y1="10" x2="32" y2="55" stroke="#fecaca" stroke-width="1.4" opacity="0.85"/>
        </g>
      </svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
        <defs>
          <filter id="s" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="1.5" stdDeviation="1.5" flood-color="#000000" flood-opacity="0.55"/>
          </filter>
        </defs>
        <g filter="url(#s)">
          <path
            d="M32 4 C34.6 4 36.2 7.5 36.8 13 L37.4 24.5 L59 37.5 L59 42.5 L37.8 37.8 L38.6 49.5 L48.5 55.2 L48.5 59.5 L32 56.4 L15.5 59.5 L15.5 55.2 L25.4 49.5 L26.2 37.8 L5 42.5 L5 37.5 L26.6 24.5 L27.2 13 C27.8 7.5 29.4 4 32 4 Z"
            fill="#f8fafc"
            stroke="${stroke}"
            stroke-width="2.3"
            stroke-linejoin="round"
          />
          <path
            d="M32 8.5 L34.8 26.5 L55.5 38.8 L36.2 35.8 L36.8 50.8 L32 53.2 L27.2 50.8 L27.8 35.8 L8.5 38.8 L29.2 26.5 Z"
            fill="${fill}"
            opacity="0.92"
          />
        </g>
      </svg>`;

  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  iconCache.set(key, url);
  return url;
}

const airportSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28">
  <circle cx="14" cy="14" r="10" fill="#0f172a" stroke="#38bdf8" stroke-width="2.5"/>
  <circle cx="14" cy="14" r="4" fill="#38bdf8"/>
</svg>`;
const airportIconUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(airportSvg);

export default function App() {
  const [lostMilitaryPlanes, setLostMilitaryPlanes] = useState([]);

  const viewerRef = useRef(null);
  const viewerInstanceRef = useRef(null);
  const planesMapRef = useRef(new Map());
  const entitiesMapRef = useRef(new Map());
  const [selectedPlane, setSelectedPlane] = useState(null);

  const focusOnPlane = (plane) => {
    const viewer = viewerInstanceRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    const entity = viewer.entities.getById(plane.hex);
    if (entity) {
      viewer.flyTo(entity, {
        duration: 1.5,
        offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-45), 30000),
      });
    }
  };

  useEffect(() => {
    const viewer = new Cesium.Viewer(viewerRef.current, {
      animation: false,
      timeline: false,
      baseLayerPicker: false,
      geocoder: false,
      homeButton: true,
      sceneModePicker: true,
      navigationHelpButton: false,
      fullscreenButton: true,
      infoBox: false,
      selectionIndicator: false,
      baseLayer: new Cesium.ImageryLayer(
        new Cesium.OpenStreetMapImageryProvider({
          url: 'https://tile.openstreetmap.org/',
        })
      ),
    });
    viewerInstanceRef.current = viewer;

    viewer.clock.clockStep = Cesium.ClockStep.SYSTEM_CLOCK;
    viewer.clock.shouldAnimate = true;

    viewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(49.8671, 40.4093, 800000),
      orientation: { heading: 0, pitch: Cesium.Math.toRadians(-90), roll: 0 },
    });

    Object.entries(AZ_AIRPORTS).forEach(([code, ap]) => {
      viewer.entities.add({
        id: `airport-${code}`,
        position: Cesium.Cartesian3.fromDegrees(ap.lon, ap.lat, 0),
        billboard: {
          image: airportIconUrl,
          width: 20,
          height: 20,
          verticalOrigin: Cesium.VerticalOrigin.CENTER,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        label: {
          text: `${code} - ${ap.name}`,
          font: 'bold 11px sans-serif',
          fillColor: Cesium.Color.fromCssColorString('#e0f2fe'),
          backgroundColor: Cesium.Color.fromCssColorString('#0f172a').withAlpha(0.75),
          showBackground: true,
          backgroundPadding: new Cesium.Cartesian2(6, 3),
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 2,
          verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
          pixelOffset: new Cesium.Cartesian2(0, -14),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 800000),
        },
      });
    });

    const fetchAndDrawPlanes = async () => {
      try {
        const response = await fetch('https://skytrack-backend-j6az.onrender.com/api/planes-az');
        if (!response.ok) throw new Error(`Server xətası: ${response.status}`);

        const data = await response.json();
        if (viewer.isDestroyed()) return;

        if (!data.planes || data.planes.length === 0) return;

        const currentIds = new Set();
        const now = Cesium.JulianDate.now();

        const currentMilitary = new Set(data.planes.filter((p) => p.is_military).map((p) => p.hex));

        if (planesMapRef.current.size > 0) {
          planesMapRef.current.forEach((oldPlane, hex) => {
            if (oldPlane.is_military && !currentMilitary.has(hex)) {
              setLostMilitaryPlanes((prev) => {
                if (prev.some((p) => p.hex === hex)) return prev;

                const newLost = {
                  hex: oldPlane.hex,
                  callsign: oldPlane.callsign || oldPlane.hex,
                  lat: oldPlane.lat,
                  lon: oldPlane.lon,
                  alt: oldPlane.alt,
                  time: new Date().toLocaleTimeString(),
                };
                return [newLost, ...prev].slice(0, 5);
              });
            }
          });
        }

        data.planes.forEach((plane) => {
          if (!plane.hex || typeof plane.lat !== 'number' || typeof plane.lon !== 'number') return;
          if (!isFinite(plane.lat) || !isFinite(plane.lon)) return;

          currentIds.add(plane.hex);
          planesMapRef.current.set(plane.hex, plane);

          const headingRad = Cesium.Math.toRadians(plane.heading || 0);
          const altMeters = (typeof plane.alt === 'number' ? plane.alt : 10000) * FEET_TO_METERS;
          const color = plane.is_military ? Cesium.Color.RED : (STATUS_COLORS[plane.status] || Cesium.Color.CYAN);
          const position = Cesium.Cartesian3.fromDegrees(plane.lon, plane.lat, altMeters);
          const iconUrl = getAircraftIconUrl(Boolean(plane.is_military), plane.status);
          const iconSize = plane.is_military ? 38 : 34;

          let entry = entitiesMapRef.current.get(plane.hex);

          if (!entry) {
            const positionProperty = new Cesium.SampledPositionProperty();
            positionProperty.addSample(now, position);
            positionProperty.setInterpolationOptions({
              interpolationDegree: 2,
              interpolationAlgorithm: Cesium.LagrangePolynomialApproximation,
            });
            positionProperty.forwardExtrapolationType = Cesium.ExtrapolationType.HOLD;
            positionProperty.backwardExtrapolationType = Cesium.ExtrapolationType.HOLD;

            const entity = viewer.entities.add({
              id: plane.hex,
              name: plane.callsign || plane.hex,
              position: positionProperty,
              billboard: {
                image: iconUrl,
                width: iconSize,
                height: iconSize,
                rotation: -headingRad,
                alignedAxis: Cesium.Cartesian3.ZERO,
                disableDepthTestDistance: Number.POSITIVE_INFINITY,
                scaleByDistance: new Cesium.NearFarScalar(20000, 1.25, 900000, 0.85),
              },
              label: {
                text: plane.callsign || plane.hex,
                font: 'bold 11px monospace',
                fillColor: plane.is_military ? Cesium.Color.fromCssColorString('#fecaca') : Cesium.Color.WHITE,
                backgroundColor: Cesium.Color.fromCssColorString('#0f172a').withAlpha(0.72),
                showBackground: true,
                backgroundPadding: new Cesium.Cartesian2(5, 2),
                style: Cesium.LabelStyle.FILL_AND_OUTLINE,
                outlineColor: Cesium.Color.BLACK,
                outlineWidth: 2,
                verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
                pixelOffset: new Cesium.Cartesian2(0, -22),
                disableDepthTestDistance: Number.POSITIVE_INFINITY,
                distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 450000),
              },
            });

            entitiesMapRef.current.set(plane.hex, { entity, positionProperty, trailEntity: null });
          } else {
            entry.positionProperty.addSample(now, position);
            if (entry.entity.billboard) {
              entry.entity.billboard.image = iconUrl;
              entry.entity.billboard.width = iconSize;
              entry.entity.billboard.height = iconSize;
              entry.entity.billboard.rotation = -headingRad;
            }
          }

          const entry2 = entitiesMapRef.current.get(plane.hex);
          if (plane.target_airport && AZ_AIRPORTS[plane.target_airport]) {
            const target = AZ_AIRPORTS[plane.target_airport];
            if (entry2.trailEntity) {
              entry2.trailEntity.polyline.material = new Cesium.PolylineGlowMaterialProperty({
                glowPower: 0.2,
                color: color.withAlpha(0.85),
              });
            } else {
              const trailEntity = viewer.entities.add({
                id: `trail-${plane.hex}`,
                polyline: {
                  positions: new Cesium.CallbackProperty(() => {
                    const currentTime = viewer.clock.currentTime;
                    const pos = entry2.positionProperty.getValue(currentTime);
                    if (!pos) return [];
                    return [pos, Cesium.Cartesian3.fromDegrees(target.lon, target.lat, 0)];
                  }, false),
                  width: 2.2,
                  material: new Cesium.PolylineGlowMaterialProperty({
                    glowPower: 0.2,
                    color: color.withAlpha(0.85),
                  }),
                  arcType: Cesium.ArcType.GEODESIC,
                },
              });
              entry2.trailEntity = trailEntity;
            }
          } else if (entry2.trailEntity) {
            viewer.entities.remove(entry2.trailEntity);
            entry2.trailEntity = null;
          }
        });

        entitiesMapRef.current.forEach((entry, hex) => {
          if (!currentIds.has(hex)) {
            viewer.entities.remove(entry.entity);
            if (entry.trailEntity) viewer.entities.remove(entry.trailEntity);
            entitiesMapRef.current.delete(hex);
            planesMapRef.current.delete(hex);
          }
        });
      } catch (error) {
        console.error('❌ Backend-ə qoşulma xətası:', error.message);
      }
    };

    const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
    handler.setInputAction((click) => {
      const pickedObject = viewer.scene.pick(click.position);
      if (Cesium.defined(pickedObject) && pickedObject.id) {
        const entity = pickedObject.id;
        const plane = planesMapRef.current.get(entity.id);
        if (plane) {
          setSelectedPlane(plane);
          viewer.flyTo(entity, {
            duration: 1.5,
            offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-45), 30000),
          });
          return;
        }
      }
      setSelectedPlane(null);
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    fetchAndDrawPlanes();
    const intervalId = setInterval(fetchAndDrawPlanes, 10000);

    return () => {
      clearInterval(intervalId);
      handler.destroy();
      entitiesMapRef.current.clear();
      planesMapRef.current.clear();
      if (!viewer.isDestroyed()) viewer.destroy();
    };
  }, []);

  return (
    <div className="app-container">
      <div className="top-bar">
        <div className="hud">
          <h1>🌍 SkyTrack 3D</h1>
          <p>Real vaxt rejimində təyyarələr</p>
        </div>
      </div>

      <div ref={viewerRef} className="cesium-container" />

      <InboundPanel
        onPlaneClick={(plane) => {
          setSelectedPlane(plane);
          focusOnPlane(plane);
        }}
      />
      <LandedPanel />

      {lostMilitaryPlanes.length > 0 && (
        <div
          style={{
            position: 'absolute',
            bottom: '280px',
            right: '20px',
            width: '280px',
            backgroundColor: 'rgba(30, 10, 10, 0.9)',
            border: '1px solid #ff4d4d',
            borderRadius: '8px',
            padding: '12px',
            zIndex: 1000,
            boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
            color: 'white',
            fontFamily: 'sans-serif',
          }}
        >
          <h3
            style={{
              color: '#ff4d4d',
              margin: '0 0 10px 0',
              fontSize: '14px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            ⚠️ Siqnal İtirən Hərbi Təyyarələr
          </h3>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: '12px' }}>
            {lostMilitaryPlanes.map((plane, idx) => (
              <li
                key={idx}
                style={{
                  borderBottom: '1px solid #444',
                  padding: '8px 0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold' }}>
                  <span>🎖️ {plane.callsign}</span>
                  <span style={{ color: '#aaa', fontSize: '10px' }}>{plane.time}</span>
                </div>
                <div style={{ color: '#ccc', fontSize: '11px' }}>
                  Son koordinat: {plane.lat?.toFixed(3)}, {plane.lon?.toFixed(3)}
                </div>
                <div style={{ color: '#ff4d4d', fontSize: '10px', fontStyle: 'italic' }}>
                  Sistem söndürüldü / Siqnal itdi
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {selectedPlane && (
        <div className="info-panel">
          <button className="close-btn" onClick={() => setSelectedPlane(null)}>✕</button>
          <h2>✈️ {selectedPlane.callsign || selectedPlane.hex} {selectedPlane.is_military && '🎖️'}</h2>
          <p><strong>Ölkə:</strong> {selectedPlane.country || '—'}</p>
          <p><strong>Hündürlük:</strong> {selectedPlane.alt ? Math.round(selectedPlane.alt).toLocaleString() + ' ft' : '—'}</p>
          <p><strong>Sürət:</strong> {selectedPlane.speed ? Math.round(selectedPlane.speed) + ' kts' : '—'}</p>
          <p><strong>İstiqamət:</strong> {selectedPlane.heading != null ? Math.round(selectedPlane.heading) + '°' : '—'}</p>
          <p><strong>Status:</strong> {STATUS_LABELS[selectedPlane.status] || selectedPlane.status || '—'}</p>

          {selectedPlane.origin && selectedPlane.destination && (
            <p><strong>Marşrut:</strong> {selectedPlane.origin} → {selectedPlane.destination}</p>
          )}

          {selectedPlane.target_airport && (
            <p><strong>Hədəf:</strong> {selectedPlane.target_airport} ({selectedPlane.airport_city})</p>
          )}
          {selectedPlane.distance_nm != null && (
            <p><strong>Məsafə:</strong> {selectedPlane.distance_nm} NM</p>
          )}
          {selectedPlane.eta_minutes != null && (
            <p><strong>ETA:</strong> {selectedPlane.eta_minutes} dəq</p>
          )}
          <p><strong>Koordinat:</strong> {selectedPlane.lat?.toFixed(3)}, {selectedPlane.lon?.toFixed(3)}</p>
        </div>
      )}
    </div>
  );
}