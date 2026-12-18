import type { LatLng } from "@/lib/geo";

// Lethela delivers around Midrand, Tembisa and Ivory Park. Without a box, the free geocoder
// answered common township names with places elsewhere (Ebony Park in Cape Town, Mayibuye in
// East London, Phomolong in Kroonstad), which priced deliveries hundreds of kilometres long.
// About 15 km each way around Klipfontein View: the whole 10 km delivery zone with room to spare.
// A wider box still let same-name places in Boksburg (Phomolong) through.
export const SERVICE_AREA_BOX = { west: 27.98, north: -25.82, east: 28.32, south: -26.12 };

export function insideServiceArea(point: LatLng) {
  return (
    point.lat <= SERVICE_AREA_BOX.north &&
    point.lat >= SERVICE_AREA_BOX.south &&
    point.lng >= SERVICE_AREA_BOX.west &&
    point.lng <= SERVICE_AREA_BOX.east
  );
}
