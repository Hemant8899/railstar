export type Station = {
  isHalt?: boolean;
  name: string;
  code: string;
  arrival: string;
  departure: string;
  distance: number;
  platform: string;
  actualArrival?: string;
  actualDeparture?: string;
  provenance?: string;
  status?: string;
  arrivalDay?: number;
  departureDay?: number;
};
export type Train = {
  number: string;
  name: string;
  category: string;
  from: string;
  to: string;
  duration: string;
  scheduledDeparture?: string;
  scheduledArrival?: string;
  travelClasses?: string[];
  runningDays?: string[];
  distance: number;
  stations: Station[];
  current: number;
  delay: number;
  live?: {
    locationStatus?: string;
    isLive: boolean;
    updatedAt: string;
    startDate: string;
    status: string;
    statusText: string;
    trackingMode: string;
    distanceCovered: number;
    exceptions: string[];
    previousStation?: string;
    currentStation?: string;
    nextStation?: string;
    nextStationCode?: string;
    eta?: string;
    speedKmph?: number;
    freshness?: string;
    delayAvailable?: boolean;
    confidence?: string;
    latitude?: number;
    longitude?: number;
    progressPercent?: number;
  };
};
export const trains: Train[] = [
  {
    number: "12951",
    name: "Mumbai Rajdhani Express",
    category: "Rajdhani",
    from: "Mumbai Central",
    to: "New Delhi",
    duration: "15h 32m",
    distance: 1384,
    current: 2,
    delay: 12,
    stations: [
      {
        name: "Mumbai Central",
        code: "MMCT",
        arrival: "—",
        departure: "17:00",
        distance: 0,
        platform: "1",
      },
      {
        name: "Surat",
        code: "ST",
        arrival: "19:43",
        departure: "19:48",
        distance: 263,
        platform: "1",
      },
      {
        name: "Vadodara Junction",
        code: "BRC",
        arrival: "21:13",
        departure: "21:23",
        distance: 392,
        platform: "2",
      },
      {
        name: "Ratlam Junction",
        code: "RTM",
        arrival: "00:10",
        departure: "00:15",
        distance: 653,
        platform: "4",
      },
      {
        name: "Kota Junction",
        code: "KOTA",
        arrival: "03:03",
        departure: "03:08",
        distance: 920,
        platform: "1",
      },
      {
        name: "New Delhi",
        code: "NDLS",
        arrival: "08:32",
        departure: "—",
        distance: 1384,
        platform: "3",
      },
    ],
  },
  {
    number: "12002",
    name: "Bhopal Shatabdi Express",
    category: "Shatabdi",
    from: "New Delhi",
    to: "Rani Kamlapati",
    duration: "8h 40m",
    distance: 707,
    current: 1,
    delay: 0,
    stations: [
      {
        name: "New Delhi",
        code: "NDLS",
        arrival: "—",
        departure: "06:00",
        distance: 0,
        platform: "1",
      },
      {
        name: "Agra Cantt",
        code: "AGC",
        arrival: "07:50",
        departure: "07:55",
        distance: 195,
        platform: "2",
      },
      {
        name: "Gwalior Junction",
        code: "GWL",
        arrival: "09:08",
        departure: "09:13",
        distance: 313,
        platform: "1",
      },
      {
        name: "Rani Kamlapati",
        code: "RKMP",
        arrival: "14:40",
        departure: "—",
        distance: 707,
        platform: "1",
      },
    ],
  },
  {
    number: "22436",
    name: "Vande Bharat Express",
    category: "Vande Bharat",
    from: "New Delhi",
    to: "Varanasi Junction",
    duration: "8h 00m",
    distance: 759,
    current: 1,
    delay: 0,
    stations: [
      {
        name: "New Delhi",
        code: "NDLS",
        arrival: "—",
        departure: "06:00",
        distance: 0,
        platform: "16",
      },
      {
        name: "Kanpur Central",
        code: "CNB",
        arrival: "10:08",
        departure: "10:10",
        distance: 440,
        platform: "1",
      },
      {
        name: "Prayagraj Junction",
        code: "PRYJ",
        arrival: "12:08",
        departure: "12:10",
        distance: 635,
        platform: "6",
      },
      {
        name: "Varanasi Junction",
        code: "BSB",
        arrival: "14:00",
        departure: "—",
        distance: 759,
        platform: "1",
      },
    ],
  },
  {
    number: "12259",
    name: "Sealdah Duronto Express",
    category: "Duronto",
    from: "Sealdah",
    to: "New Delhi",
    duration: "17h 45m",
    distance: 1457,
    current: 1,
    delay: 24,
    stations: [
      {
        name: "Sealdah",
        code: "SDAH",
        arrival: "—",
        departure: "18:30",
        distance: 0,
        platform: "9",
      },
      {
        name: "Dhanbad Junction",
        code: "DHN",
        arrival: "21:42",
        departure: "21:47",
        distance: 269,
        platform: "3",
      },
      {
        name: "Kanpur Central",
        code: "CNB",
        arrival: "07:35",
        departure: "07:40",
        distance: 1017,
        platform: "1",
      },
      {
        name: "New Delhi",
        code: "NDLS",
        arrival: "12:15",
        departure: "—",
        distance: 1457,
        platform: "6",
      },
    ],
  },
];
export function findTrain(query: string): Train | undefined {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return undefined;
  return trains.find(
    (train) => train.number === normalized || train.name.toLowerCase().includes(normalized),
  );
}
export function delayedTime(time: string, minutes: number): string {
  if (time === "—") return time;
  const [hours, mins] = time.split(":").map(Number);
  if (hours === undefined || mins === undefined) return time;
  const total = (hours * 60 + mins + minutes) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
