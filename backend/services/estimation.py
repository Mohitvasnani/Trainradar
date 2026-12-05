"""
Position estimation and selecting response format
"""

from datetime import datetime, timedelta


from app.estimate import estimate_position
from app.find_current_leg import find_live_leg
from services import snapshots
from services.cache import get_service_cached, get_route
from services.geometry import route_plausibility, is_implausible, straight_line_track



GraceTime = timedelta( minutes=30 )


def is_train_running (svc,now):
   
    temp =svc.get("temporalData",{})
    arr = temp.get("arrival") or{}


    departure = temp.get("departure") or {}
    if arr.get("isCancelled") or departure.get("isCancelled"):  return False

    origin = (svc.get("origin") or [{}])[0]
    dest = (svc.get("destination") or [{}])[0]
    origin_dep= (origin.get("temporalData") or{}).get("scheduleAdvertised")
    dest_arr = (dest.get("temporalData") or {}).get("scheduleAdvertised")
    if not origin_dep or not dest_arr:
        return False

    start = datetime.fromisoformat(origin_dep)
    end = datetime.fromisoformat(dest_arr)+GraceTime
    return start <= now <=end


def get_lateness(temporal):    
    arr = temporal.get("arrival") or {}
    departure =temporal.get("departure") or {}
    late = departure.get("realtimeAdvertisedLateness")
    if late is None:
        late = arr.get("realtimeAdvertisedLateness")
    return late
def forecast_lateness(temporal):
    # The board often has a forecast time but no lateness figure
    for key in ("departure", "arrival"):
        times = temporal.get(key) or {}
        sched = times.get("scheduleAdvertised")
        forecast = times.get("realtimeForecast")
        if sched and forecast:
            delay = datetime.fromisoformat(forecast) - datetime.fromisoformat(sched)
            return round(delay.total_seconds() / 60)
    return None

def lateness_from_locations(locations):
    # Fallback for when the board sends no lateness: minutes late at the last
    # stop with an actual time. Negative means early
    for loc in reversed(locations):
        temporal = loc.get("temporalData") or {}
        for key in ("departure", "arrival"):
            times = temporal.get(key) or {}
            sched = times.get("scheduleAdvertised")
            actual = times.get("realtimeActual")
            if sched and actual:
                delay = datetime.fromisoformat(actual) - datetime.fromisoformat(sched)
                return round(delay.total_seconds() / 60)
    return None


def get_station_name(svc, key):
    entries = svc.get(key) or [{}]
    return entries[0].get("location",{}).get("description")


def estimate_trainPosition(svc, token, run_date,now):
  
    meta = svc.get("scheduleMetadata", {})
    identity = meta.get("identity")

    reported = svc.get("temporalData", {})
    need_live = (get_lateness(reported) is None
                 and forecast_lateness(reported) is None)
    service = get_service_cached(token, identity, run_date, need_live)

    locations =service.get("service", {}).get("locations", [])
    snapshots.record(meta, run_date, locations)
    calling = []
    for loc in locations:
        name = loc.get("location", {}).get("description")
        if name:
            calling.append(name)

    leg = find_live_leg(service, now)
    if leg is None: return None
    a,b = leg

    track = get_route(a["crs"], b["crs"])
    approximate = False
    if track is None:
        track = straight_line_track(a["crs"], b["crs"])
        approximate = True
    if track is None:
        return None

    pos = estimate_position(track, a["departure"], b["arrival"], now)
    temporal = svc.get("temporalData", {})
    lateness = get_lateness(temporal)
    if lateness is None:
        lateness = lateness_from_locations(locations)
    if lateness is None:
        # Last choice: a prediction. Trains from Neon have no actual times
        lateness = forecast_lateness(temporal)

    return{
        "uid": identity,
        "headcode": meta.get("trainReportingIdentity"),
        "operator": meta.get("operator", {}).get("name"),
        "runDate": run_date,
        "origin": get_station_name(svc, "origin"),
        "destination": get_station_name(svc, "destination"),
        "callingPoints": calling,
        "legFrom": a["name"], "legTo": b["name"],
        "legFromCrs": a["crs"],
        "legToCrs": b["crs"],
        "lat":round(pos.y, 5),
        "lon":round(pos.x, 5),
        "latenessMinutes": lateness,
        "status": temporal.get("status"),
        "estimatedAt": now.isoformat(timespec="seconds"),
        # Durations rather than clock times, so the browser can animate the
        # leg without caring about time zones or its own clock being wrong
        "legElapsedSeconds": round((now - a["departure"]).total_seconds()),
        "legSeconds": round((b["arrival"] - a["departure"]).total_seconds()),
        "isEstimate": True,
        "isApproximate": approximate}


def full_depboard(svc):
   
    meta = svc.get("scheduleMetadata", {})
    temp = svc.get("temporalData", {})
    arrival = temp.get("arrival") or {}
    departure = temp.get("departure") or {}

    return{"uid": meta.get("identity"),
        "headcode": meta.get("trainReportingIdentity"),
        "runDate": meta.get("departureDate"),

        "operator": meta.get("operator", {}).get("name"),
        "origin": get_station_name(svc, "origin"),
        "destination": get_station_name(svc,"destination"),
        "latenessMinutes": get_lateness(temp),
        "isCancelled": arrival.get("isCancelled", False)or departure.get("isCancelled", False),
        "status": temp.get("status")}


def format_stop(point):
  
    location = point.get("location", {})
    crs = (location.get("shortCodes") or [None])[0]
    if not crs:
        return None

    temp= point.get("temporalData", {})
    arr =temp.get("arrival") or {}
    dep =temp.get("departure") or {}

    real_arr = arr.get("realtimeActual")
    real_dep= dep.get("realtimeActual")
    platform = (point.get("locationMetadata",{}).get("platform",{})or{}).get("actual")

    return{
        "crs": crs,
        "name": location.get("description", "?"),
        "schedArr": arr.get("scheduleAdvertised") or arr.get("scheduleInternal"),
        "schedDep": dep.get("scheduleAdvertised") or dep.get("scheduleInternal"),
        "actualArr": real_arr,
        "actualDep": real_dep,
        "passed": False,
        "isCancelled": arr.get("isCancelled", False) or dep.get("isCancelled", False),
        "platform": platform}


def _last_passed_index(ser, now, stops):
    # Works out how far through the journey "now" is, by crs index rather
    # than by whether RTT has happened to fill in realtimeActual yet.
    leg = find_live_leg(ser, now)
    if leg is not None:
        from_crs = leg[0]["crs"]
        for i, s in enumerate(stops):
            if s["crs"] == from_crs:
                return i
        return -1

    if not stops:
        return -1

    first_dep = stops[0].get("schedDep") or stops[0].get("schedArr")
    last_arr = stops[-1].get("schedArr") or stops[-1].get("schedDep")
    try:
        if last_arr and now > datetime.fromisoformat(last_arr):
            return len(stops) - 1
        if first_dep and now < datetime.fromisoformat(first_dep):
            return -1
    except ValueError:
        pass

    return -1


def journey_building(token,identity,run_date,now):
    ser = get_service_cached(token, identity, run_date, need_live=True)
    locations =ser.get("service", {}).get("locations", [])
    stops=[format_stop(loc) for loc in locations]
    stops =[s for s in stops if s]

    passed_upto = _last_passed_index(ser, now, stops)
    for i, s in enumerate(stops):
        s["passed"] = i <= passed_upto

    legs=[]
    for a, b in zip(stops, stops[1:]):
        track = get_route(a["crs"], b["crs"])
        ratio = None
        approximate = False

        if track is not None:
            ratio = route_plausibility(track, a["crs"], b["crs"])
            if is_implausible(ratio):
                track = None
                ratio = None

        if track is None:
            track = straight_line_track(a["crs"], b["crs"])
            approximate = True

        if track is None:
            continue

        legs.append({"from": a["crs"],
            "to": b["crs"],

            "passed": b["passed"],
            "approximate": approximate,
            "ratio": round(ratio, 2) if ratio is not None else None,
            "coordinates": [[round(y, 5), round(x, 5)] for x, y in track.coords]})

    return {"uid": identity, "runDate":run_date, "stops":stops, "legs":legs}