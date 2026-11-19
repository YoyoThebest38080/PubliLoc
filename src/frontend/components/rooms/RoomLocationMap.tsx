'use client';

import React, { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ExternalLink, MapPin } from 'lucide-react';

interface RoomLocationMapProps {
  latitude: number;
  longitude: number;
  roomNom: string;
  adresse: string;
  codePostal?: string;
  ville?: string;
}

// Invalide la taille après le premier rendu pour garantir le bon affichage des tuiles OSM
function MapResizer() {
  const map = useMap();
  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 200);
    return () => clearTimeout(timer);
  }, [map]);
  return null;
}

function createPinIcon(title: string) {
  const escapedTitle = title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  return L.divIcon({
    className: 'publiloc-osm-pin',
    html: `
      <div style="position: relative; display: flex; flex-direction: column; align-items: center; transform: translate(-50%, -100%);">
        <div style="background: #0f172a; color: #f8fafc; font-size: 11px; font-weight: 700; padding: 4px 8px; border-radius: 6px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.3); white-space: nowrap; margin-bottom: 3px; border: 1px solid rgba(255,255,255,0.2);">
          ${escapedTitle}
        </div>
        <div style="width: 32px; height: 32px; background: #0284c7; border: 2.5px solid #ffffff; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); box-shadow: 0 4px 8px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center;">
          <div style="width: 10px; height: 10px; background: #ffffff; border-radius: 50%; transform: rotate(45deg);"></div>
        </div>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -42],
  });
}

export default function RoomLocationMap({
  latitude,
  longitude,
  roomNom,
  adresse,
  codePostal,
  ville,
}: RoomLocationMapProps) {
  // Dégradation propre si les coordonnées sont absentes ou invalides
  if (
    latitude === null ||
    latitude === undefined ||
    longitude === null ||
    longitude === undefined ||
    isNaN(latitude) ||
    isNaN(longitude)
  ) {
    return null;
  }

  const osmUrl = `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`;
  const pinIcon = createPinIcon(roomNom);

  return (
    <div className="w-full h-full relative" id="room-osm-map-container">
      <MapContainer
        center={[latitude, longitude]}
        zoom={16}
        scrollWheelZoom={false}
        className="w-full h-full min-h-[260px] sm:min-h-[300px] z-0"
        style={{ width: '100%', height: '100%' }}
      >
        <MapResizer />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributeurs'
          url="/api/tiles/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        <Marker position={[latitude, longitude]} icon={pinIcon}>
          <Popup className="publiloc-map-popup">
            <div className="p-1 space-y-1.5 text-slate-900">
              <h4 className="font-bold text-xs sm:text-sm text-slate-900 leading-tight">
                {roomNom}
              </h4>
              <p className="text-xxs text-slate-600 flex items-start gap-1">
                <MapPin className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                <span>
                  {adresse}
                  {codePostal || ville ? `, ${codePostal ?? ''} ${ville ?? ''}` : ''}
                </span>
              </p>
              <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between">
                <a
                  href={osmUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xxs font-semibold text-blue-600 hover:text-blue-800 transition-colors"
                >
                  <span>Ouvrir sur OpenStreetMap</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </div>
            </div>
          </Popup>
        </Marker>
      </MapContainer>
    </div>
  );
}
