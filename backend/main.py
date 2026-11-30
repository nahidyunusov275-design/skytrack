from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import httpx
import time
import math
import asyncio

app = FastAPI(title="SkyTrack 3D API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------- CACHE ----------
_cache = {}
_route_cache = {}
CACHE_TTL = 10
OPENSKY_CACHE_TTL = 60
ROUTE_CACHE_TTL = 3600

def get_cache(key, ttl=CACHE_TTL):
    if key in _cache:
        data, ts = _cache[key]
        if time.time() - ts < ttl:
            return data
    return None

def set_cache(key, data):
    _cache[key] = (data, time.time())

# ---------- HAVA LİMANLARI ----------
AZ_AIRPORTS = {
    # AZƏRBAYCAN
    "GYD": {"name": "Bakı Heydər Əliyev", "city": "Bakı",     "lat": 40.4675, "lon": 50.0467},
    "NAJ": {"name": "Naxçıvan",           "city": "Naxçıvan", "lat": 39.1888, "lon": 45.4584},
    "GAN": {"name": "Gəncə",              "city": "Gəncə",    "lat": 40.7377, "lon": 46.3176},
    "LLK": {"name": "Lənkəran",           "city": "Lənkəran", "lat": 38.7464, "lon": 48.8180},
    "GBB": {"name": "Qəbələ",             "city": "Qəbələ",   "lat": 40.8267, "lon": 47.7125},
    "ZTU": {"name": "Zaqatala",           "city": "Zaqatala", "lat": 41.5622, "lon": 46.6672},
    "FZL": {"name": "Füzuli",             "city": "Füzuli",   "lat": 39.5942, "lon": 47.1967},
    # GÜRCÜSTAN
    "TBS": {"name": "Tbilisi",            "city": "Tbilisi",  "lat": 41.6692, "lon": 44.9547},
    "BUS": {"name": "Batumi",             "city": "Batumi",   "lat": 41.6103, "lon": 41.5997},
    "KUT": {"name": "Kutaisi",            "city": "Kutaisi",  "lat": 42.1767, "lon": 42.4826},
    # ERMƏNİSTAN
    "EVN": {"name": "İrəvan Zvartnots",   "city": "İrəvan",   "lat": 40.1473, "lon": 44.3959},
    # RUSİYA
    "MCX": {"name": "Mahaçqala Uytash",   "city": "Mahaçqala","lat": 42.8168, "lon": 47.6523},
    "AER": {"name": "Soçi Adler",         "city": "Soçi",     "lat": 43.4499, "lon": 39.9566},
    "KRR": {"name": "Krasnodar",          "city": "Krasnodar","lat": 45.0347, "lon": 39.1706},
    "STW": {"name": "Stavropol",          "city": "Stavropol","lat": 45.1092, "lon": 42.1128},
    "ROV": {"name": "Rostov-on-Don",      "city": "Rostov",   "lat": 47.2582, "lon": 39.8181},
    "VOG": {"name": "Volgograd",          "city": "Volgograd","lat": 48.7825, "lon": 44.3456},
    "ASF": {"name": "Astrakhan",          "city": "Astrakhan","lat": 46.2833, "lon": 48.0063},
    # İRAN
    "IKA": {"name": "Tehran İmam Xomeyni","city": "Tehran",   "lat": 35.4161, "lon": 51.1522},
    "THR": {"name": "Tehran Mehrabad",    "city": "Tehran",   "lat": 35.6892, "lon": 51.3134},
    "TBZ": {"name": "Təbriz",             "city": "Təbriz",   "lat": 38.1339, "lon": 46.2350},
    "ADU": {"name": "Ərdəbil",            "city": "Ərdəbil",  "lat": 38.3257, "lon": 48.4243},
    "RAS": {"name": "Rəşt",               "city": "Rəşt",     "lat": 37.3233, "lon": 49.6178},
    # TÜRKİYƏ
    "ERZ": {"name": "Ərzurum",            "city": "Ərzurum",  "lat": 39.9565, "lon": 41.1702},
    "VAN": {"name": "Van Ferit Melen",    "city": "Van",      "lat": 38.4682, "lon": 43.3323},
    "KSY": {"name": "Kars Harakani",      "city": "Kars",     "lat": 40.5622, "lon": 43.1150},
    "IGD": {"name": "Iğdır",              "city": "Iğdır",    "lat": 39.9767, "lon": 43.8664},
    "TZX": {"name": "Trabzon",            "city": "Trabzon",  "lat": 40.9950, "lon": 39.7897},
    "ESB": {"name": "Ankara Esenboğa",    "city": "Ankara",   "lat": 40.1281, "lon": 32.9951},
    "ASR": {"name": "Kayseri",            "city": "Kayseri",  "lat": 38.7704, "lon": 35.4954},
    "SZF": {"name": "Samsun",             "city": "Samsun",   "lat": 41.2545, "lon": 36.5671},
    # TÜRKMƏNİSTAN
    "ASB": {"name": "Aşqabad",            "city": "Aşqabad",  "lat": 37.9868, "lon": 58.3610},
    "KRW": {"name": "Türkmənbaşı",        "city": "Türkmənbaşı","lat": 40.0633, "lon": 53.0072},
    # QAZAXISTAN
    "SCO": {"name": "Aktau",              "city": "Aktau",    "lat": 43.8601, "lon": 51.0919},
    "GUW": {"name": "Atırau",             "city": "Atırau",   "lat": 47.1219, "lon": 51.8214},
    # İRAQ
    "BGW": {"name": "Bağdad",             "city": "Bağdad",   "lat": 33.2625, "lon": 44.2346},
    "EBL": {"name": "Ərbil",              "city": "Ərbil",    "lat": 36.2376, "lon": 43.9632},
}

AZ_CENTER = {"lat": 40.3, "lon": 47.5}

# ---------- ÇOXNÖQTƏLİ SORĞU ----------
QUERY_RADIUS_NM = 250
QUERY_POINTS = [
    (40.3, 47.5),   # Mərkəz (Bakı)
    (47.8, 47.5),   # Şimal (Rusiya)
    (32.8, 47.5),   # Cənub (İraq)
    (40.3, 57.3),   # Şərq (Türkmənistan)
    (40.3, 37.7),   # Qərb (Türkiyə)
]
RADIUS_NM = 700

# ---------- HƏRBİ TƏYYARƏLƏR ----------
MILITARY_HEX_PREFIXES = ["AE", "43C", "3F", "E4", "AF"]
MILITARY_CALLSIGNS = ["RCH", "SAM", "CFC", "IAM", "GAF", "RRR", "ASY", "BAF", "HAF", "PLF", "SVF", "TUAF", "AAC", "NATO"]

def is_military_plane(hex_code, callsign):
    if hex_code:
        hex_upper = hex_code.upper()
        for prefix in MILITARY_HEX_PREFIXES:
            if hex_upper.startswith(prefix):
                return True
    if callsign:
        callsign_upper = callsign.upper()
        for mil_cs in MILITARY_CALLSIGNS:
            if callsign_upper.startswith(mil_cs):
                return True
    return False

# ---------- HELPERS ----------
def _get(p, *keys):
    for k in keys:
        v = p.get(k)
        if v is not None:
            return v
    return None

def _num(v):
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    return None

def haversine(lat1, lon1, lat2, lon2):
    R = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi/2)**2 + math.cos(phi1)*math.cos(phi2)*math.sin(dlambda/2)**2
    return 2 * R * math.atan2(math.sqrt(a), math.sqrt(1-a))

def bearing(lat1, lon1, lat2, lon2):
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dlon = math.radians(lon2 - lon1)
    x = math.sin(dlon) * math.cos(phi2)
    y = math.cos(phi1)*math.sin(phi2) - math.sin(phi1)*math.cos(phi2)*math.cos(dlon)
    return (math.degrees(math.atan2(x, y)) + 360) % 360

async def fetch_flight_route(client, callsign):
    if not callsign:
        return None, None

    cache_key = f"route:{callsign}"
    if cache_key in _route_cache:
        data, ts = _route_cache[cache_key]
        if time.time() - ts < ROUTE_CACHE_TTL:
            return data

    try:
        url = f"https://api.adsbdb.com/v0/callsign/{callsign}"
        r = await client.get(url, timeout=5)
        if r.status_code == 200:
            data = r.json()
            route = data.get("response", {}).get("flightroute", {})
            origin = route.get("origin", {}).get("iata_code")
            destination = route.get("destination", {}).get("iata_code")
            result = (origin, destination)
            _route_cache[cache_key] = (result, time.time())
            return result
    except Exception:
        pass
    return None, None

def find_target_airport(lat, lon, heading, alt):
    if not isinstance(heading, (int, float)) or alt > 15000:
        return None

    best, best_score = None, float('inf')
    for code, ap in AZ_AIRPORTS.items():
        dist_km = haversine(lat, lon, ap["lat"], ap["lon"])
        dist_nm = dist_km / 1.852

        if dist_nm > 100:
            continue

        brg = bearing(lat, lon, ap["lat"], ap["lon"])
        diff = abs((heading - brg + 180) % 360 - 180)

        if diff > 90:
            continue

        score = dist_nm + diff * 0.5
        if score < best_score:
            best_score = score
            best = {
                "code": code,
                "name": ap["name"],
                "city": ap["city"],
                "distance_nm": round(dist_nm, 1),
                "bearing_diff": round(diff, 1),
            }
    return best

def classify_plane(alt, speed, target):
    if not isinstance(alt, (int, float)):
        alt = 0
    if not isinstance(speed, (int, float)):
        speed = 0

    if alt < 500 and speed < 50:
        return "ground"
    if target is None:
        return "cruise"
    dist = target["distance_nm"]
    diff = target["bearing_diff"]
    if alt < 10000 and diff < 60 and dist < 30:
        return "landing"
    if alt < 20000 and diff < 90 and dist < 100:
        return "approach"
    if alt < 30000 and diff < 60 and dist < 150:
        return "descending"
    if diff < 30 and dist < 200:
        return "inbound"
    return "cruise"

def calculate_eta(distance_nm, groundspeed_kts):
    if not isinstance(groundspeed_kts, (int, float)) or groundspeed_kts < 50:
        return None
    return round((distance_nm / groundspeed_kts) * 60, 1)

# ---------- API FALLBACK ----------
HEADERS = {
    "Accept": "application/json",
    "User-Agent": "SkyTrack3D/2.9 (https://skytrack-3d-iota.vercel.app)",
}

async def fetch_adsb_lol(client, lat, lon, radius_nm):
    url = f"https://api.adsb.lol/v2/point/{lat}/{lon}/{radius_nm}"
    r = await client.get(url, timeout=8)
    r.raise_for_status()
    return r.json().get("ac", []), "adsb.lol"

async def fetch_adsb_fi(client, lat, lon, radius_nm):
    url = f"https://opendata.adsb.fi/api/v2/lat/{lat}/lon/{lon}/dist/{radius_nm}"
    r = await client.get(url, timeout=8)
    r.raise_for_status()
    return r.json().get("aircraft", []), "adsb.fi"

async def fetch_airplanes_live(client, lat, lon, radius_nm):
    url = f"https://api.airplanes.live/v2/point/{lat}/{lon}/{radius_nm}"
    r = await client.get(url, timeout=8)
    r.raise_for_status()
    return r.json().get("ac", []), "airplanes.live"

async def fetch_opensky(client, lat, lon, radius_nm):
    # 4 kvadrantda sorğu (700 NM radius üçün)
    quadrants = [
        (40.3, 47.5, 52.0, 62.8),  # NE
        (40.3, 32.2, 52.0, 47.5),  # NW
        (28.6, 47.5, 40.3, 62.8),  # SE
        (28.6, 32.2, 40.3, 47.5),  # SW
    ]
    all_planes = []
    for (lamin, lomin, lamax, lomax) in quadrants:
        try:
            url = f"https://opensky-network.org/api/states/all?lamin={lamin}&lomin={lomin}&lamax={lamax}&lomax={lomax}"
            r = await client.get(url, timeout=15)
            r.raise_for_status()
            states = r.json().get("states") or []
            for s in states:
                alt_m = s[13] if s[13] is not None else s[7]
                if not isinstance(alt_m, (int, float)):
                    alt_m = None
                alt_ft = round(alt_m * 3.28084, 1) if alt_m is not None else None

                vel = s[9] if isinstance(s[9], (int, float)) else None
                speed_kts = round(vel * 1.94384, 1) if vel is not None else None

                hdg = s[10] if isinstance(s[10], (int, float)) else None

                all_planes.append({
                    "hex": s[0],
                    "callsign": (s[1] or "").strip(),
                    "lat": s[6],
                    "lon": s[5],
                    "alt": alt_ft,
                    "speed": speed_kts,
                    "heading": hdg,
                    "country": s[2],
                })
        except Exception as e:
            print(f"OpenSky quadrant failed: {e}")
    return all_planes, "opensky"

async def fetch_planes(lat, lon, radius_nm):
    try:
        cache_key = f"planes:{lat}:{lon}:{radius_nm}"
        cached = get_cache(cache_key)
        if cached:
            return cached

        all_planes = {}
        sources_used = []

        async with httpx.AsyncClient(headers=HEADERS, follow_redirects=True) as client:
            # 5 nöqtə × 3 API = 15 paralel sorğu
            tasks = []
            for (qlat, qlon) in QUERY_POINTS:
                tasks.append(fetch_adsb_lol(client, qlat, qlon, QUERY_RADIUS_NM))
                tasks.append(fetch_adsb_fi(client, qlat, qlon, QUERY_RADIUS_NM))
                tasks.append(fetch_airplanes_live(client, qlat, qlon, QUERY_RADIUS_NM))

            results = await asyncio.gather(*tasks, return_exceptions=True)

            for r in results:
                if isinstance(r, Exception):
                    continue
                planes, source = r
                if planes:
                    sources_used.append(f"{source}({len(planes)})")
                    for p in planes:
                        hex_id = p.get("hex")
                        if hex_id and hex_id not in all_planes:
                            all_planes[hex_id] = p

            # OpenSky fallback (yalnız hamısı uğursuz olsa)
            if not all_planes:
                opensky_cache_key = f"opensky:{lat}:{lon}:{radius_nm}"
                opensky_cached = get_cache(opensky_cache_key, OPENSKY_CACHE_TTL)
                if opensky_cached:
                    sources_used.append(f"opensky-cache({len(opensky_cached)})")
                    for p in opensky_cached:
                        hex_id = p.get("hex")
                        if hex_id and hex_id not in all_planes:
                            all_planes[hex_id] = p
                else:
                    try:
                        planes, source = await fetch_opensky(client, lat, lon, radius_nm)
                        if planes:
                            sources_used.append(f"{source}({len(planes)})")
                            set_cache(opensky_cache_key, planes)
                            for p in planes:
                                hex_id = p.get("hex")
                                if hex_id and hex_id not in all_planes:
                                    all_planes[hex_id] = p
                    except Exception as e:
                        print(f"❌ opensky failed: {e}")

        merged_planes = list(all_planes.values())
        result = {
            "source": " + ".join(sources_used) if sources_used else "none",
            "count": len(merged_planes),
            "planes": merged_planes,
        }
        set_cache(cache_key, result)
        return result
    except Exception as e:
        print(f"❌❌❌ fetch_planes CRASH: {e}")
        return {"source": "error", "count": 0, "planes": []}

# ---------- ENDPOINTS ----------
@app.get("/")
def root():
    return {"status": "ok", "service": "SkyTrack 3D", "version": "2.9"}

@app.get("/api/planes
@app.get("/api/planes-3d")
async def planes_3d():
    return await fetch_planes(AZ_CENTER["lat"], AZ_CENTER["lon"], RADIUS_NM)

@app.get("/api/planes-az")
async def planes_az(status: str = None):
    result = await fetch_planes(AZ_CENTER["lat"], AZ_CENTER["lon"], RADIUS_NM)
    enriched = []

    async with httpx.AsyncClient() as client:
        route_tasks = []
        for p in result["planes"]:
            callsign = _get(p, "callsign", "flight") or ""
            if isinstance(callsign, str):
                route_tasks.append(fetch_flight_route(client, callsign.strip()))
            else:
                route_tasks.append(asyncio.sleep(0, result=(None, None)))

        routes = await asyncio.gather(*route_tasks)

    for i, p in enumerate(result["planes"]):
        lat = _num(_get(p, "lat"))
        lon = _num(_get(p, "lon"))
        if lat is None or lon is None:
            continue

        alt = _num(_get(p, "alt", "alt_baro"))
        if alt is None:
            alt = 0

        speed = _num(_get(p, "speed", "gs"))
        if speed is None:
            speed = 0

        heading = _num(_get(p, "heading", "track"))

        callsign = _get(p, "callsign", "flight") or ""
        if not isinstance(callsign, str):
            callsign = ""

        if speed > 700:
            speed = 0

        target = find_target_airport(lat, lon, heading, alt)
        plane_status = classify_plane(alt, speed, target)

        if status and plane_status != status:
            continue

        eta = None
        if target and plane_status in ("landing", "approach", "descending", "inbound"):
            eta = calculate_eta(target["distance_nm"], speed)

        origin, destination = routes[i]
        mil_check = is_military_plane(p.get("hex"), callsign.strip())

        enriched.append({
            "hex": p.get("hex"),
            "callsign": callsign.strip(),
            "lat": lat,
            "lon": lon,
            "alt": alt,
            "speed": round(speed, 1) if speed else 0,
            "heading": heading,
            "country": p.get("country", ""),
            "status": plane_status,
            "origin": origin,
            "destination": destination,
            "target_airport": target["code"] if target else None,
            "airport_name": target["name"] if target else None,
            "airport_city": target["city"] if target else None,
            "distance_nm": target["distance_nm"] if target else None,
            "bearing_diff": target["bearing_diff"] if target else None,
            "eta_minutes": eta,
            "is_military": mil_check,
        })

    order = {"landing": 0, "approach": 1, "descending": 2, "inbound": 3, "cruise": 4, "ground": 5}
    enriched.sort(key=lambda x: (order.get(x["status"], 6), x["eta_minutes"] or 99999))

    counts = {}
    for p in enriched:
        counts[p["status"]] = counts.get(p["status"], 0) + 1

    return {
        "source": result["source"],
        "count": len(enriched),
        "counts": counts,
        "landing_count": sum(1 for p in enriched if p["status"] in ("landing", "approach")),
        "planes": enriched,
    }
         