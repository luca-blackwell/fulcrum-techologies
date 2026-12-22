"""The cities Atlas knows. Every map has the same size, so the engine and the camera work for all.

lon, lat: the point the map's metres are measured from. The map runs from 925 m west to
5,090 m east of it, and from 6,650 m south to 2,220 m north.
rush: how many times as long as on empty roads a trip takes in the evening rush (TomTom Traffic Index, 2025).
"""
import math

KY = 110900
CITIES = {
    'atlanta': {'lon': -84.41, 'lat': 33.795, 'states': ['GA'], 'rush': 1.958,
        'hospitals': ['Grady Health System', 'Emory University Hospital Midtown', 'Piedmont Atlanta Hospital'],
        'full': {'English Ave.': 'English Avenue'},
        'hoods': ('Midtown;Old Fourth Ward;Sweet Auburn;Five Points;South Downtown;Castleberry Hill;Vine City;English Avenue;'
                  'Home Park;Atlantic Station;Ansley Park;Virginia Highland;Inman Park;Cabbagetown;Reynoldstown;'
                  'Little Five Points;Atlanta University Center;West End;Mechanicsville;Summerhill;Grove Park;Bankhead;'
                  'Buckhead;Lindbergh;Brookwood Hills;Howell Station;Pittsburgh;Peoplestown;East Atlanta Village;Edgewood;'
                  'Druid Hills;Hotel District').split(';'),
    },
    'denver': {'lon': -105.019, 'lat': 39.762, 'states': ['CO'], 'rush': 1.759,
        'station': ['railway_station'], 'rail': ['light_rail'],
        'hospitals': ['Denver Health Medical Center', "HCA HealthONE Sloan's Lake ER", 'St Joseph Hospital Heliport', 'Presbyterian-Saint Lukes Medical Center Heliport'],
        'full': {'River North RiNo Art District': 'RiNo', 'Lower Downtown': 'LoDo', 'La Alma–Lincoln Park': 'Lincoln Park', 'Central Business District': 'Downtown'},
        'hoods': ('Sloan Lake;Lower Highland;Highland;West Highland;Berkeley;Sunnyside;Chaffee Park;Globeville;Cole;RiNo;Union Station;Ballpark;'
                  'Curtis Park;Five Points;Whittier;North Capitol Hill;City Park West;Cheesman Park;Capitol Hill;Civic Center;Lincoln Park;Auraria;'
                  'Downtown;LoDo;Jefferson Park;West Colfax;Sun Valley;Villa Park;Barnum;Valverde;Alamo Placita;Baker').split(';'),
    },
    'chicago': {'lon': -87.665, 'lat': 41.905, 'states': ['IL'], 'rush': 1.848,
        'hospitals': ['Rush University Medical Center', 'Saint Mary of Nazareth Hospital', 'John H. Stroger, Jr. Hospital of Cook County',
                      'Northwestern Memorial Hospital', 'Insight Hospital & Medical Center', 'Saint Joseph Hospital'],
        'full': {'Loop': 'The Loop', 'Fulton Market District': 'Fulton Market'},
        'hoods': ('Lincoln Park;Park West;Ranch Triangle;Sheffield Neighbors;Bucktown;Wicker Park;East Village;Noble Square;Old Town;Gold Coast;'
                  'Near North Side;Cabrini-Green;River West;River North;Streeterville;Magnificent Mile;The Loop;New East Side;West Loop;Fulton Market;'
                  "Greektown;Near West Side;Little Italy;University Village;Illinois Medical District;Pilsen;East Pilsen;Chinatown;South Loop;"
                  "Printer's Row;Near South Side;Motor Row;Pulaski Park").split(';'),
    },
}
WEST, EAST, SOUTH, NORTH = -925.1, 5087.9, -6654.0, 2218.0
AROUND = 2035.0  # metres of streets beyond the map that still count


def kx(city):
    return 111320 * math.cos(math.radians(CITIES[city]['lat']))


def box(city, more=0.0):
    c = CITIES[city]
    return (c['lon'] + (WEST - more) / kx(city), c['lat'] + (SOUTH - more) / KY, c['lon'] + (EAST + more) / kx(city), c['lat'] + (NORTH + more) / KY)


def wide(city):
    return box(city, AROUND)
