from datetime import datetime




def get_leg_times(loc):
    
    temp = loc.get("temporalData", {})

    def pick(kind):
        block = temp.get(kind) or {}
        t = block.get("scheduleAdvertised") or block.get("scheduleInternal")
        return datetime.fromisoformat(t) if t else None

    return {
        "name": loc.get("location", {}).get("description", "?"),
        "crs": (loc.get("location", {}).get("shortCodes") or [None])[0],
        "arrival": pick("arrival"),
        "departure": pick("departure")}


def find_live_leg(service, now):
    
    locations = service.get("service", {}).get("locations", [])
    legs = [get_leg_times(loc) for loc in locations]
    
    for i in range(len(legs) - 1):
        a,b = legs[i], legs[i + 1]
        if a["departure"] and b["arrival"] and a["departure"] <= now <= b["arrival"]:
            return a,b
    return None
