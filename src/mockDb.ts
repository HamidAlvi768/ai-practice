export const cabData = [
  {
    pickup: "I-8 Markaz",
    destination: "Blue Area",
    distanceKm: 9,
    baseFare: 100,
    ratePerKm: 35,
  },
  {
    pickup: "G-11 Markaz",
    destination: "F-6 Markaz",
    distanceKm: 10,
    baseFare: 100,
    ratePerKm: 35,
  },
  {
    pickup: "Saddar Rawalpindi",
    destination: "Blue Area",
    distanceKm: 16,
    baseFare: 150,
    ratePerKm: 40,
  },
];

export function getCabDetails(pickup: string, destination: string) {
  return cabData.find(
    (cab) =>
      cab.pickup.toLowerCase() === pickup.toLowerCase() &&
      cab.destination.toLowerCase() === destination.toLowerCase()
  );
}

export function calculateFare(
  baseFare: number,
  distanceKm: number,
  ratePerKm: number
): number {
  return baseFare + distanceKm * ratePerKm;
}