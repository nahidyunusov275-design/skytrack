from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import httpx
import time
import math
import asyncio
import os
import logging

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("skytrack")

app = FastAPI(title="SkyTrack 3D API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ============ CONFIG ============
AZ_CENTER = {"lat": 40.3, "lon": 47.5}
RADIUS_NM = 450  # 300 -> 450 NM (Xəzər, Qafqaz, Şərqi Türkiyə, Şimali İran)

CACHE_TTL_ADSB = 15
CACHE_TTL_OPENSKY = 300
STALE_CACHE_TTL = 21600
ROUTE_CACHE_TTL = 3600
ROUTE_CACHE_MAX = 1000

OPENSKY_CLIENT_ID = os.getenv("OPENSKY_CLIENT_ID")
OPENSKY_CLIENT_SECRET = os.getenv("OPENSKY_CLIENT_SECRET")
OPENSKY_TOKEN_URL = "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token"

HEADERS = {
    "Accept": "application/json",
    "User-Agent": "SkyTrack3D/3.9 (https://skytrack-3d-iota.vercel.app)",
}

# ============ CACHE ============
_cache = {}
_route_cache = {}
_fetch_lock = asyncio.Lock()
_route_semaphore = asyncio.Semaphore(5)
_adsb_lol_blocked_until = 0.0
_adsb_fi_blocked_until = 0.0

# OpenSky OAuth2 token cache
_opensky_token = {"token": None, "expires_at": 0.0}
_token_lock = asyncio.Lock()


def get_cache(key):
    if key in _cache:
        data, ts = _cache[key]
        ttl = data.get("ttl", CACHE_TTL_ADSB)
        if time.time() - ts < ttl:
            return data
    return None


def get_stale_cache(key):
    if key in _cache:
        data, ts = _cache[key]
        if time.time() - ts < STALE_CACHE_TTL:
            return data
    return None


def set_cache(key, data):
    _cache[key] = (data, time.time())


def _route_cache_set(key, value):
    _route_cache[key] = (value, time.time())
    if len(_route_cache) > ROUTE_CACHE_MAX:
        now = time.time()
        expired = [k for k, v in _route_cache.items() if now - v[1] > ROUTE_CACHE_TTL]
        for k in expired:
            del _route_cache[k]


# ============ AIRPORTS ============
AZ_AIRPORTS = {
    "GYD": {"name": "Bakı Heydər Əliyev", "city": "Bakı",     "lat": 40.4675, "lon": 50.0467},
    "NAJ": {"name": "Naxçıvan",           "city": "Naxçıvan", "lat": 39.1888, "lon": 45.4584},
    "GAN": {"name": "Gəncə",              "city": "Gəncə",    "lat": 40.7377, "lon": 46.3176},
    "LLK": {"name": "Lənkəran",           "city": "Lənkəran", "lat": 38.7464, "lon": 48.8180},
    "GBB": {"name": "Qəbələ",             "city": "Qəbələ",   "lat": 40.8267, "lon": 47.7125},
    "ZTU": {"name": "Zaqatala",           "city": "Zaqatala", "lat": 41.5622, "lon": 46.6672},
    "FZL": {"name": "Füzuli",             "city": "Füzuli",   "lat": 39.5942, "lon": 47.1967},
}

NEARBY_AIRPORTS = {
    "TBS": {"name": "Tbilisi",            "city": "Tbilisi",  "lat": 41.6692, "lon": 44.9547},
    "EVN": {"name": "İrəvan Zvartnots",   "city": "İrəvan",   "lat": 40.1473, "lon": 44.3959},
    "MCX": {"name": "Mahaçqala Uytash",   "city": "Mahaçqala","lat": 42.8168, "lon": 47.6523},
}

ALL_AIRPORTS = {**AZ_AIRPORTS, **NEARBY_AIRPORTS}

# ============ MILITARY ============
MILITARY_HEX_PREFIXES = ["AE", "43C", "3F", "E4", "AF"]
MILITARY_CALLSIGNS = ["RCH", "SAM", "CFC", "IAM", "GAF", "RRR", "ASY", "BAF", "HAF", "PLF", "SVF", "TUAF", "AAC", "NATO"]


def is_military_plane(hex_code, callsign):
    if hex_code:
        h = hex_code.upper()
        for prefix in MILITARY_HEX_PREFIXES:
            if h.startswith(prefix):
                return True
    if callsign:
        c = callsign.upper()
        for mc in MILITARY_CALLSIGNS:
            if c.startswith(mc):
                return True
    return False


# ============ HELPERS ============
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


def _alt(v):
    if v == "ground":
        return 0.0
    return _num(v)


def haversine(lat1, lon1, lat2, lon2):
    R = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * R * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def bearing(lat1, lon1, lat2, lon2):
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dlon = math.radians(lon2 - lon1)
    x = math.sin(dlon) * math.cos(phi2)
    y = math.cos(phi1) * math.sin(phi2) - math.sin(phi1) * math.cos(phi2) * math.cos(dlon)
    return (math.degrees(math.atan2(x, y)) + 360) % 360


def find_target_airport(lat, lon, heading, alt):
    if alt is None:
        return None
    if alt > 500 and not isinstance(heading, (int, float)):
        return None

    max_dist_nm = 300 if alt > 15000 else 100
    best, best_score = None, float("inf")

    for code, ap in ALL_AIRPORTS.items():
        dist_km = haversine(lat, lon, ap["lat"], ap["lon"])
        dist_nm = dist_km / 1.852
        if dist_nm > max_dist_nm:
            continue

        if alt > 500:
            brg = bearing(lat, lon, ap["lat"], ap["lon"])
            diff = abs((heading - brg + 180) % 360 - 180)
            if diff > 90:
                continue
        else:
            diff = 0

        score = dist_nm + diff * 0.5
        if score < best_score:
            best_score = score
            best = {
                "code": code, "name": ap["name"], "city": ap["city"],
                "distance_nm": round(dist_nm, 1), "bearing_diff": round(diff, 1),
            }
    return best


def classify_plane(alt, speed, target):
    if alt is None or speed is None:
        return "unknown"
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
    if diff < 30 and dist < 300:
        return "inbound"
    return "cruise"


def calculate_eta(distance_nm, groundspeed_kts, alt_ft):
    if not isinstance(groundspeed_kts, (int, float)) or groundspeed_kts < 50:
        return None
    if alt_ft is None:
        return None

    flight_min = (distance_nm / groundspeed_kts) * 60
    descent_min = max(0, (alt_ft - 1000) / 3000)
    return round(flight_min + descent_min, 1)


# ============ OPENSKY OAUTH2 ============
async def get_opensky_token(client):
    now = time.time()
    if _opensky_token["token"] and now < _opensky_token["expires_at"] - 60:
        return _opensky_token["token"]

    async with _token_lock:
        if _opensky_token["token"] and time.time() < _opensky_token["expires_at"] - 60:
            return _opensky_token["token"]

        if not OPENSKY_CLIENT_ID or not OPENSKY_CLIENT_SECRET:
            return None

        try:
            r = await client.post(
                OPENSKY_TOKEN_URL,
                data={
                    "grant_type": "client_credentials",
                    "client_id": OPENSKY_CLIENT_ID,
                    "client_secret": OPENSKY_CLIENT_SECRET,
                },
                timeout=10,
            )
            r.raise_for_status()
            data = r.json()
            token = data["access_token"]
            expires_in = data.get("expires_in", 1800)
            _opensky_token["token"] = token
            _opensky_token["expires_at"] = time.time() + expires_in
            return token
        except Exception as e:
            logger.error(f"OpenSky token fetch failed: {e}")
            return None


# ============ ROUTE FETCH ============
async def fetch_flight_route(client, callsign):
    if not callsign:
        return None, None
    cache_key = f"route:{callsign}"
    if cache_key in _route_cache:
        data, ts = _route_cache[cache_key]
        if time.time() - ts < ROUTE_CACHE_TTL:
            return data
    async with _route_semaphore:
        try:
            url = f"https://api.adsbdb.com/v0/callsign/{callsign}"
            r = await client.get(url, timeout=3)
            if r.status_code == 200:
                data = r.json()
                route = (data.get("response") or {}).get("flightroute") or {}
                origin = (route.get("origin") or {}).get("iata_code")
                destination = (route.get("destination") or {}).get("iata_code")
                result = (origin, destination)
                _route_cache_set(cache_key, result)
                return result
        except Exception:
            pass
    return None, None


# ============ FETCHERS ============
async def fetch_adsb_lol(client, lat, lon, radius_nm):
    url = f"https://api.adsb.lol/v2/point/{lat}/{lon}/{radius_nm}"
    r = await client.get(url, timeout=12)
    r.raise_for_status()
    return r.json().get("ac") or []


async def fetch_adsb_fi(client, lat, lon, radius_nm):
    url = f"https://opendata.adsb.fi/api/v2/lat/{lat}/lon/{lon}/dist/{radius_nm}"
    r = await client.get(url, timeout=12)
    r.raise_for_status()
    return r.json().get("ac") or []


def _opensky_to_adsb(states):
    out = []
    for s in states or []:
        if len(s) < 17:
            continue
        lat, lon = s[6], s[5]
        if lat is None or lon is None:
            continue
        alt_m = s[7]
        vel_ms = s[9]
        track = s[10]
        vrate_ms = s[11]
        alt_ft = int(alt_m * 3.28084) if alt_m is not None else None
        gs_kts = round(vel_ms * 1.94384, 1) if vel_ms is not None else None
        vrate_fpm = int(vrate_ms * 196.85) if vrate_ms is not None else None
        out.append({
            "hex": (s[0] or "").lower(),
            "flight": (s[1] or "").strip(),
            "lat": lat,
            "lon": lon,
            "alt_baro": alt_ft,
            "gs": gs_kts,
            "track": track,
            "baro_rate": vrate_fpm,
            "country": s[2] or "",
        })
    return out


async def fetch_opensky(client, lat, lon, radius_nm):
    dlat = radius_nm / 60.0
    dlon = radius_nm / (60.0 * math.cos(math.radians(lat)))
    params = {
        "lamin": lat - dlat, "lamax": lat + dlat,
        "lomin": lon - dlon, "lomax": lon + dlon,
    }
    token = await get_opensky_token(client)
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    r = await client.get(
        "https://opensky-network.org/api/states/all",
        params=params, headers=headers, timeout=15,
    )
    r.raise_for_status()
    return _opensky_to_adsb(r.json().get("states") or [])


def _merge_plane(existing, incoming):
    merged = dict(existing)
    for k, v in incoming.items():
        if merged.get(k) in (None, "", 0) and v not in (None, "", 0):
            merged[k] = v
    return merged


# ============ MAIN FETCH ============
async def fetch_planes(lat, lon, radius_nm, force=False):
    global _adsb_lol_blocked_until, _adsb_fi_blocked_until
    cache_key = f"planes:{lat}:{lon}:{radius_nm}"

    if not force:
        cached = get_cache(cache_key)
        if cached:
            return cached

    async with _fetch_lock:
        if not force:
            cached = get_cache(cache_key)
            if cached:
                return cached

        all_planes = {}
        sources_used = []
        now = time.time()

        async with httpx.AsyncClient(headers=HEADERS, follow_redirects=True) as client:
            tasks = []
            names = []

            if now >= _adsb_lol_blocked_until:
                tasks.append(asyncio.create_task(fetch_adsb_lol(client, lat, lon, radius_nm)))
                names.append("adsb.lol")

            if now >= _adsb_fi_blocked_until:
                tasks.append(asyncio.create_task(fetch_adsb_fi(client, lat, lon, radius_nm)))
                names.append("adsb.fi")

            tasks.append(asyncio.create_task(fetch_opensky(client, lat, lon, radius_nm)))
            names.append("opensky")

            results = await asyncio.gather(*tasks, return_exceptions=True)

            for name, res in zip(names, results):
                if isinstance(res, Exception):
                    logger.warning(f"{name} failed: {res}")
                    if name == "adsb.lol":
                        _adsb_lol_blocked_until = time.time() + 180
                    elif name == "adsb.fi":
                        _adsb_fi_blocked_until = time.time() + 180
                    continue

                if res:
                    sources_used.append(f"{name}({len(res)})")
                    for p in res:
                        hex_id = (p.get("hex") or "").strip().lower()
                        if not hex_id:
                            continue
                        p["hex"] = hex_id
                        if hex_id in all_planes:
                            all_planes[hex_id] = _merge_plane(all_planes[hex_id], p)
                        else:
                            all_planes[hex_id] = p

        if not all_planes:
            stale = get_stale_cache(cache_key)
            if stale:
                logger.info(f"returning stale cache: {stale['count']} planes")
                return stale
            return {"source": "error", "count": 0, "planes": [], "ttl": CACHE_TTL_ADSB}

        ttl = CACHE_TTL_ADSB if ("adsb.lol" in "".join(sources_used) or "adsb.fi" in "".join(sources_used)) else CACHE_TTL_OPENSKY
        result = {
            "source": "+".join(sources_used),
            "count": len(all_planes),
            "planes": list(all_planes.values()),
            "ttl": ttl,
        }
        set_cache(cache_key, result)
        logger.info(f"fetched {result['count']} unique planes from {result['source']}")
        return result


# ============ ROUTE HELPERS ============
async def _fetch_routes_with_timeout(planes, timeout=4.0):
    async with httpx.AsyncClient() as client:
        tasks = []
        indices = []
        for i, p in enumerate(planes):
            callsign = _get(p, "callsign", "flight") or ""
            if isinstance(callsign, str) and callsign.strip():
                tasks.append(asyncio.create_task(fetch_flight_route(client, callsign.strip())))
                indices.append(i)

        if not tasks:
            return [(None, None)] * len(planes)

        done, pending = await asyncio.wait(tasks, timeout=timeout)
        for t in pending:
            t.cancel()

        results = [(None, None)] * len(planes)
        for task, idx in zip(tasks, indices):
            if task.done() and not task.cancelled():
                try:
                    results[idx] = task.result()
                except Exception:
                    pass
        return results


# ============ ENDPOINTS ============
@app.get("/")
def root():
    return {"status": "ok", "service": "SkyTrack 3D", "version": "3.9"}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/api/debug")
async def debug(force: bool = False, reset_block: bool = False):
    global _adsb_lol_blocked_until, _adsb_fi_blocked_until
    if reset_block:
        _adsb_lol_blocked_until = 0.0
        _adsb_fi_blocked_until = 0.0
    result = await fetch_planes(AZ_CENTER["lat"], AZ_CENTER["lon"], RADIUS_NM, force=force)
    return {
        "source": result["source"],
        "count": result["count"],
        "cache_keys": list(_cache.keys()),
        "adsb_lol_blocked_until": _adsb_lol_blocked_until,
        "adsb_fi_blocked_until": _adsb_fi_blocked_until,
        "opensky_authenticated": bool(OPENSKY_CLIENT_ID and OPENSKY_CLIENT_SECRET),
        "opensky_token_valid": bool(_opensky_token["token"] and time.time() < _opensky_token["expires_at"]),
        "now": time.time(),
    }


@app.get("/api/planes-3d")
async def planes_3d():
    return await fetch_planes(AZ_CENTER["lat"], AZ_CENTER["lon"], RADIUS_NM)


@app.get("/api/planes-az")
async def planes_az(status: str = None, military_only: bool = False):
    result = await fetch_planes(AZ_CENTER["lat"], AZ_CENTER["lon"], RADIUS_NM)
    routes = await _fetch_routes_with_timeout(result["planes"], timeout=4.0)

    enriched = []
    for i, p in enumerate(result["planes"]):
        lat = _num(_get(p, "lat"))
        lon = _num(_get(p, "lon"))
        if lat is None or lon is None:
            continue

        alt = _alt(_get(p, "alt", "alt_baro"))
        speed = _num(_get(p, "speed", "gs"))
        heading = _num(_get(p, "heading", "track"))
        callsign = _get(p, "callsign", "flight") or ""
        if not isinstance(callsign, str):
            callsign = ""

        if speed is not None and speed > 700:
            speed = None

        target = find_target_airport(lat, lon, heading, alt)
        if target and target["code"] not in AZ_AIRPORTS:
            target = None

        origin, destination = routes[i]

        if destination and destination not in AZ_AIRPORTS:
            target = None
            plane_status = "cruise"
        else:
            plane_status = classify_plane(alt, speed, target)

        if status and plane_status != status:
            continue

        eta = None
        if target and plane_status in ("landing", "approach", "descending", "inbound"):
            eta = calculate_eta(target["distance_nm"], speed, alt)

        mil_check = is_military_plane(p.get("hex"), callsign.strip())

        if military_only and not mil_check:
            continue

        enriched.append({
            "hex": p.get("hex"),
            "callsign": callsign.strip(),
            "lat": lat, "lon": lon,
            "alt": alt if alt is not None else 0,
            "speed": round(speed, 1) if speed is not None else 0,
            "heading": heading,
            "country": p.get("country", ""),
            "status": plane_status,
            "origin": origin, "destination": destination,
            "target_airport": target["code"] if target else None,
            "airport_name": target["name"] if target else None,
            "airport_city": target["city"] if target else None,
            "distance_nm": target["distance_nm"] if target else None,
            "bearing_diff": target["bearing_diff"] if target else None,
            "eta_minutes": eta,
            "is_military": mil_check,
        })

    order = {"landing": 0, "approach": 1, "descending": 2, "inbound": 3,
             "cruise": 4, "ground": 5, "unknown": 6}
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