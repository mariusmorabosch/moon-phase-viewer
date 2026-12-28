export interface Place { id: string; name: string; lat: number; lon: number; tz: string }

const p = (name: string, lat: number, lon: number, tz: string): Place =>
  ({ id: name.toLowerCase().replace(/[^a-z]+/g, '-'), name, lat, lon, tz })

export const places: Place[] = [
  p('Barcelona', 41.3874, 2.1686, 'Europe/Madrid'),
  p('Amsterdam', 52.3676, 4.9041, 'Europe/Amsterdam'),
  p('Auckland', -36.8509, 174.7645, 'Pacific/Auckland'),
  p('Berlin', 52.52, 13.405, 'Europe/Berlin'),
  p('Buenos Aires', -34.6037, -58.3816, 'America/Argentina/Buenos_Aires'),
  p('Cairo', 30.0444, 31.2357, 'Africa/Cairo'),
  p('Cape Town', -33.9249, 18.4241, 'Africa/Johannesburg'),
  p('Honolulu', 21.3069, -157.8583, 'Pacific/Honolulu'),
  p('Istanbul', 41.0082, 28.9784, 'Europe/Istanbul'),
  p('Lisbon', 38.7223, -9.1393, 'Europe/Lisbon'),
  p('London', 51.5072, -0.1276, 'Europe/London'),
  p('Los Angeles', 34.0522, -118.2437, 'America/Los_Angeles'),
  p('Madrid', 40.4168, -3.7038, 'Europe/Madrid'),
  p('Mexico City', 19.4326, -99.1332, 'America/Mexico_City'),
  p('Mumbai', 19.076, 72.8777, 'Asia/Kolkata'),
  p('Nairobi', -1.2921, 36.8219, 'Africa/Nairobi'),
  p('New York', 40.7128, -74.006, 'America/New_York'),
  p('Paris', 48.8566, 2.3522, 'Europe/Paris'),
  p('Quito', -0.1807, -78.4678, 'America/Guayaquil'),
  p('Reykjavik', 64.1466, -21.9426, 'Atlantic/Reykjavik'),
  p('Rome', 41.9028, 12.4964, 'Europe/Rome'),
  p('Santiago', -33.4489, -70.6693, 'America/Santiago'),
  p('Singapore', 1.3521, 103.8198, 'Asia/Singapore'),
  p('Sydney', -33.8688, 151.2093, 'Australia/Sydney'),
  p('Tokyo', 35.6762, 139.6503, 'Asia/Tokyo'),
  p('Tromsø', 69.6492, 18.9553, 'Europe/Oslo'),
]
