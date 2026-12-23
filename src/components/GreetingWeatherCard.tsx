import { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Sun, Sunset, Moon } from "lucide-react";

interface GreetingWeatherCardProps {
  userName?: string;
  subtitle?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  compact?: boolean;
}

/** Obtiene el saludo correspondiente a la hora del día */
export function getGreetingData(): { greeting: string; period: "dia" | "tarde" | "noche" } {
  const hour = new Date().getHours();
  if (hour >= 6 && hour < 14) {
    return { greeting: "Buenos días", period: "dia" };
  }
  if (hour >= 14 && hour < 20) {
    return { greeting: "Buenas tardes", period: "tarde" };
  }
  return { greeting: "Buenas noches", period: "noche" };
}

/** Formatea el nombre con mayúsculas iniciales */
export function formatGreetingName(raw?: string): string {
  if (!raw) return "";
  return raw
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function CircularGauge({
  value,
  label,
  percent,
  strokeColor,
  size = "md",
}: {
  value: string;
  label?: string;
  percent: number;
  strokeColor: string;
  size?: "sm" | "md";
}) {
  const clamped = Math.max(0.08, Math.min(1, percent));
  const dim = size === "sm" ? 46 : 64;
  const r = size === "sm" ? 19 : 26;
  const stroke = size === "sm" ? 3 : 3.5;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - clamped);

  return (
    <div className="flex flex-col items-center gap-1 shrink-0">
      <div
        className="relative flex items-center justify-center"
        style={{ width: dim, height: dim }}
      >
        <svg
          width={dim}
          height={dim}
          viewBox={`0 0 ${dim} ${dim}`}
          className="-rotate-90"
        >
          <circle
            cx={dim / 2}
            cy={dim / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            className="text-muted/70"
          />
          <circle
            cx={dim / 2}
            cy={dim / 2}
            r={r}
            fill="none"
            stroke={strokeColor}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            className="transition-all duration-700"
          />
        </svg>
        <span
          className={`absolute font-bold font-mono text-foreground leading-none ${
            size === "sm" ? "text-[11px]" : "text-xs sm:text-sm"
          }`}
        >
          {value}
        </span>
      </div>
      {label && (
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
      )}
    </div>
  );
}

export function GreetingWeatherCard({
  userName,
  subtitle,
  badge,
  actions,
  compact = false,
}: GreetingWeatherCardProps) {
  const queryClient = useQueryClient();

  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const currentTime = now.toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const hourPercent = (now.getHours() * 60 + now.getMinutes()) / (24 * 60);

  const [weather, setWeather] = useState<{
    temperature: number | null;
    humidity: number | null;
  }>({ temperature: null, humidity: null });

  useEffect(() => {
    let isMounted = true;

    const fetchWeather = async (lat: number, lon: number) => {
      try {
        const data = await queryClient.fetchQuery({
          queryKey: ["weather", lat.toFixed(2), lon.toFixed(2)],
          staleTime: 15 * 60_000,
          gcTime: 30 * 60_000,
          retry: false,
          queryFn: async ({ signal }) => {
            const res = await fetch(
              `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m`,
              { signal },
            );
            if (!res.ok) throw new Error("Clima no disponible");
            const result = await res.json();
            return {
              temperature:
                typeof result.current?.temperature_2m === "number"
                  ? Math.round(result.current.temperature_2m)
                  : null,
              humidity:
                typeof result.current?.relative_humidity_2m === "number"
                  ? Math.round(result.current.relative_humidity_2m)
                  : null,
            };
          },
        });
        if (isMounted) setWeather(data);
      } catch (err) {
        console.warn("No se pudo obtener información del clima:", err);
      }
    };

    let hasCachedCoords = false;
    try {
      const cached = sessionStorage.getItem("gruper_geo_coords");
      if (cached) {
        const { lat, lon } = JSON.parse(cached);
        if (typeof lat === "number" && typeof lon === "number") {
          hasCachedCoords = true;
          fetchWeather(lat, lon);
        }
      }
    } catch {}

    if (!hasCachedCoords) {
      fetchWeather(39.19, -0.54);

      if (typeof window !== "undefined" && "geolocation" in navigator) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            try {
              sessionStorage.setItem(
                "gruper_geo_coords",
                JSON.stringify({
                  lat: pos.coords.latitude,
                  lon: pos.coords.longitude,
                }),
              );
            } catch {}
            if (isMounted) {
              fetchWeather(pos.coords.latitude, pos.coords.longitude);
            }
          },
          () => {},
          { timeout: 8000, maximumAge: 15 * 60_000 },
        );
      }
    }

    const interval = setInterval(() => {
      fetchWeather(39.19, -0.54);
    }, 15 * 60 * 1000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [queryClient]);

  const { greeting, period } = getGreetingData();
  const formattedName = formatGreetingName(userName);
  const tempPercent =
    weather.temperature !== null ? Math.max(0.08, Math.min(1, (weather.temperature + 5) / 45)) : 0.3;
  const humPercent =
    weather.humidity !== null ? Math.max(0.08, Math.min(1, weather.humidity / 100)) : 0.3;

  const PeriodIcon = period === "dia" ? Sun : period === "tarde" ? Sunset : Moon;

  if (compact) {
    return (
      <div className="rounded-2xl border border-border/80 bg-card/85 backdrop-blur-xl px-3.5 py-3 shadow-xs">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary shrink-0 border border-primary/20">
              <PeriodIcon className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-bold tracking-tight text-foreground leading-tight truncate">
                {greeting}
                {formattedName ? `, ${formattedName}` : ""}
              </h1>
              {subtitle && (
                <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <CircularGauge
              size="sm"
              value={currentTime}
              percent={hourPercent}
              strokeColor="#818cf8"
            />
            <CircularGauge
              size="sm"
              value={weather.temperature !== null ? `${weather.temperature}°C` : "--°"}
              percent={tempPercent}
              strokeColor="#34d399"
            />
            <CircularGauge
              size="sm"
              value={weather.humidity !== null ? `${weather.humidity}%` : "--%"}
              percent={humPercent}
              strokeColor="#259ffd"
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-3xl border border-border/80 bg-card/80 backdrop-blur-xl px-5 sm:px-7 py-5 sm:py-6 shadow-xs">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0 flex-1">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary shrink-0 border border-primary/25 shadow-[0_0_24px_rgba(37,159,253,0.18)]">
            <PeriodIcon className="h-7 w-7" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-foreground truncate">
                {greeting}
                {formattedName ? `, ${formattedName}` : ""}
              </h1>
              {badge}
            </div>
            {subtitle && (
              <p className="text-xs sm:text-sm text-muted-foreground mt-1 leading-relaxed">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between xl:justify-end gap-5 sm:gap-7">
          {/* Tres medidores circulares estilo Apple */}
          <div className="flex items-center gap-4 sm:gap-5">
            <CircularGauge
              value={currentTime}
              label="Hora"
              percent={hourPercent}
              strokeColor="#818cf8"
            />
            <CircularGauge
              value={weather.temperature !== null ? `${weather.temperature}°C` : "--°C"}
              label="Temp."
              percent={tempPercent}
              strokeColor="#34d399"
            />
            <CircularGauge
              value={weather.humidity !== null ? `${weather.humidity}%` : "--%"}
              label="Humedad"
              percent={humPercent}
              strokeColor="#259ffd"
            />
          </div>

          {actions && (
            <div className="flex flex-col gap-2 min-w-[165px]">
              {actions}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
