"""
Where timetable and live data comes from.

The rest of the app asks `source` for data and does not know it is RTT. A new
provider (SCHEDULE in Postgres, then Network Rail movements) is another class
with the same three methods.
"""

from typing import Protocol

import rtt_client


class TrainSource(Protocol):
    def get_access_token(self): ...

    def get_board(self, token, crs): ...

    def get_service(self, token, identity, run_date, need_live=False): ...


class RttSource:
    # Looks rtt_client up at call time, so tests can still fake it
    def get_access_token(self):
        return rtt_client.get_access_token()

    def get_board(self, token, crs):
        return rtt_client.get_location_board(token, code=crs)

    def get_service(self, token, identity, run_date, need_live=False):
        # RTT always has live data, so need_live changes nothing here
        return rtt_client.get_service(
            token, identity=identity, departure_date=run_date)


source: TrainSource = RttSource()