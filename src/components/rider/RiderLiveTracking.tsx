import { View, Text, TouchableOpacity, Image, Platform, ScrollView } from "react-native";
import React, { FC, memo, useEffect, useRef, useState, useMemo } from "react";
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from "react-native-maps";
import { indiaIntialRegion } from "@/utils/CustomMap";
import CustomText from "../shared/CustomText";
import { FontAwesome6, MaterialCommunityIcons } from "@expo/vector-icons";
import { RFValue } from "react-native-responsive-fontsize";
import { mapStyles } from "@/styles/mapStyles";
import MapViewDirections from "react-native-maps-directions";
import { Colors } from "@/utils/Constants";
import { getPoints } from "@/utils/mapUtils";
import { sendAccuracyMetric } from "@/utils/accuracy";


const apikey = process.env.EXPO_PUBLIC_MAP_API_KEY || "";

// Haversine distance in km
function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const RiderLiveTracking: FC<{
  drop: any;
  pickup: any;
  rider: any;
  status: string;
  vehicleType?: string;
  passengers?: any[];
}> = ({ drop, status, pickup, rider, vehicleType, passengers = [] }) => {
  const mapRef = useRef<MapView>(null);
  const [isUserInteracting, setIsUserInteracting] = useState(false);

  // Calculate active targets — each ONBOARD/WAITING passenger gets a target.
  // Original booker may have drop=null in passengers[] → fall back to ride-level `drop` prop.
  const activeTargets = useMemo(() => {
    const targets: any[] = [];

    passengers.forEach(p => {
      const name = `${p.firstName || ''} ${p.lastName || ''}`.trim() || 'Passenger';
      const id = p.userId?._id || p.userId || 'passenger';

      if (p.status === 'WAITING') {
        // Prefer passenger's own pickup; joiners always have one
        const lat = parseFloat(p.pickup?.latitude);
        const lng = parseFloat(p.pickup?.longitude);
        if (!isNaN(lat) && !isNaN(lng)) {
          console.log('🎯 PICKUP target:', name, lat, lng);
          targets.push({ type: 'PICKUP', latitude: lat, longitude: lng, address: p.pickup?.address || 'Pickup Point', passengerName: name, id });
        }

      } else if (p.status === 'ONBOARD') {
        // Try passenger's own drop first (joiners have this set)
        const pLat = parseFloat(p.drop?.latitude);
        const pLng = parseFloat(p.drop?.longitude);

        if (!isNaN(pLat) && !isNaN(pLng)) {
          console.log('🎯 DROP target (passenger drop):', name, pLat, pLng);
          targets.push({ type: 'DROP', latitude: pLat, longitude: pLng, address: p.drop?.address || 'Drop Point', passengerName: name, id });
        } else {
          // Original booker: their drop is in the ride-level `drop` prop
          const dLat = parseFloat(drop?.latitude);
          const dLng = parseFloat(drop?.longitude);
          if (!isNaN(dLat) && !isNaN(dLng)) {
            console.log('🎯 DROP target (ride-level drop for original booker):', name, dLat, dLng);
            targets.push({ type: 'DROP', latitude: dLat, longitude: dLng, address: drop?.address || 'Drop Point', passengerName: name, id });
          }
        }
      }
    });

    // If passengers array is empty, fall back to ride-level props
    if (targets.length === 0) {
      const toPickup = status === 'START' || status === 'ACCEPTED';
      if (toPickup && pickup) {
        const lat = parseFloat(pickup.latitude);
        const lng = parseFloat(pickup.longitude);
        if (!isNaN(lat) && !isNaN(lng)) {
          targets.push({ type: 'PICKUP', latitude: lat, longitude: lng, address: pickup.address || 'Pickup Point', passengerName: 'Passenger', id: 'main-pickup' });
        }
      } else if (drop) {
        const lat = parseFloat(drop.latitude);
        const lng = parseFloat(drop.longitude);
        if (!isNaN(lat) && !isNaN(lng)) {
          targets.push({ type: 'DROP', latitude: lat, longitude: lng, address: drop.address || 'Drop Point', passengerName: 'Passenger', id: 'main-drop' });
        }
      }
    }

    console.log('🎯 Total activeTargets:', targets.length, targets.map(t => t.passengerName));
    return targets;
  }, [passengers, pickup, drop, status]);

  // Sort targets by proximity to rider → sortedTargets[0] is always the nearest (Smart Pick primary)
  const sortedTargets = useMemo(() => {
    if (!rider?.latitude || !rider?.longitude) return activeTargets;
    return [...activeTargets].sort((a, b) => {
      const distA = haversineKm(rider.latitude, rider.longitude, a.latitude, a.longitude);
      const distB = haversineKm(rider.latitude, rider.longitude, b.latitude, b.longitude);
      return distA - distB;
    });
  }, [activeTargets, rider]);

  // Primary = nearest, Secondary = second nearest
  const primaryTarget = sortedTargets[0] || null;
  const secondaryTarget = sortedTargets[1] || null;

  const fitToMarkers = async () => {
    if (isUserInteracting) return;

    const coordinates = [];

    activeTargets.forEach(t => {
      coordinates.push({ latitude: t.latitude, longitude: t.longitude });
    });

    if (rider?.latitude && rider?.longitude) {
      coordinates.push({
        latitude: rider.latitude,
        longitude: rider.longitude,
      });
    }

    if (coordinates.length === 0) {
      if (pickup?.latitude) coordinates.push({ latitude: pickup.latitude, longitude: pickup.longitude });
      if (drop?.latitude) coordinates.push({ latitude: drop.latitude, longitude: drop.longitude });
    }

    if (coordinates.length === 0) return;

    try {
      mapRef.current?.fitToCoordinates(coordinates, {
        edgePadding: { top: 100, right: 50, bottom: 50, left: 50 }, // Added more top padding for the overlay
        animated: true,
      });
    } catch (error) {
      console.error("Error fitting to markers:", error);
    }
  };

  const fitToMarkersWithDelay = () => {
    setTimeout(() => {
      fitToMarkers();
    }, 500);
  };

  const calculateInitialRegion = () => {
    if (pickup?.latitude && drop?.latitude) {
      const latitude = (pickup.latitude + drop.latitude) / 2;
      const longitude = (pickup.longitude + drop.longitude) / 2;
      console.log("🗺️ Calculated region:", { latitude, longitude });
      return {
        latitude,
        longitude,
        latitudeDelta: 0.02,
        longitudeDelta: 0.02,
      };
    }
    if (rider?.latitude && rider?.longitude) {
      console.log("🗺️ Using rider location:", rider);
      return {
        latitude: rider.latitude,
        longitude: rider.longitude,
        latitudeDelta: 0.02,
        longitudeDelta: 0.02,
      };
    }
    console.log("🗺️ Using Digos City fallback region");
    return {
      latitude: 6.7499,
      longitude: 125.3575,
      latitudeDelta: 0.02,
      longitudeDelta: 0.02,
    };
  };

  useEffect(() => {
    console.log("🗺️ RiderLiveTracking - Pickup:", pickup);
    console.log("🗺️ RiderLiveTracking - Drop:", drop);
    console.log("🗺️ RiderLiveTracking - Rider:", rider);
    console.log("🗺️ RiderLiveTracking - Status:", status);
    console.log("🗺️ RiderLiveTracking - API Key:", apikey ? "Present" : "Missing");

    if (pickup?.latitude && drop?.latitude) fitToMarkers();
  }, [drop?.latitude, pickup?.latitude, rider?.latitude]);

  return (
    <View style={{ flex: 1 }}>
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        style={{ flex: 1 }}
        initialRegion={calculateInitialRegion()}
        showsUserLocation={true}
        showsMyLocationButton={false}
        showsCompass={true}
        showsScale={false}
        showsBuildings={true}
        showsTraffic={false}
        showsIndoors={false}
        showsPointsOfInterest={true}
        mapType="standard"
        zoomEnabled={true}
        scrollEnabled={true}
        pitchEnabled={true}
        rotateEnabled={true}
        mapPadding={{ top: 120, right: 20, bottom: 320, left: 20 }} // Extra bottom for NEXT STOPS strip
        onRegionChange={() => setIsUserInteracting(true)}
        onRegionChangeComplete={() => setIsUserInteracting(false)}
        onMapReady={() => {
          console.log("🗺️ Rider map is ready with Google provider!");
          console.log("🗺️ Map region:", calculateInitialRegion());
          setTimeout(() => fitToMarkers(), 1500);
        }}
        loadingEnabled={true}
        loadingIndicatorColor="#007AFF"
        loadingBackgroundColor="#ffffff"
      >
        {/* Primary Route — Red: Rider → Next Target */}
        {primaryTarget && typeof rider?.latitude === 'number' && typeof rider?.longitude === 'number' && !isNaN(rider.latitude) && !isNaN(rider.longitude) && (
          <MapViewDirections
            origin={{ latitude: rider.latitude, longitude: rider.longitude }}
            destination={{ latitude: primaryTarget.latitude, longitude: primaryTarget.longitude }}
            onReady={fitToMarkersWithDelay}
            apikey={apikey}
            strokeColor="red"
            strokeWidth={5}
            precision="high"
            mode="DRIVING"
            onError={(error) => console.log("🔴 Primary Directions error:", error)}
          />
        )}

        {/* Secondary Route — Gray: First Target → Second Target */}
        {primaryTarget && secondaryTarget && (
          <MapViewDirections
            origin={{ latitude: primaryTarget.latitude, longitude: primaryTarget.longitude }}
            destination={{ latitude: secondaryTarget.latitude, longitude: secondaryTarget.longitude }}
            apikey={apikey}
            strokeColor="rgba(128, 128, 128, 0.6)"
            strokeWidth={4}
            precision="high"
            mode="DRIVING"
            onError={(error) => console.log("⬜ Secondary Directions error:", error)}
          />
        )}

        {activeTargets.map((target, index) => (
          <Marker
            key={`${target.id}-${target.type}`}
            coordinate={{ latitude: target.latitude, longitude: target.longitude }}
            anchor={{ x: 0.5, y: 1 }}
            zIndex={target.type === 'PICKUP' ? 2 : 1}
            title={`${target.passengerName} (${target.type})`}
            description={target.address}
          >
            <Image
              source={
                target.type === 'PICKUP'
                  ? require("@/assets/icons/marker.png")
                  : require("@/assets/icons/drop_marker.png")
              }
              style={{ height: 30, width: 30, resizeMode: "contain" }}
            />
          </Marker>
        ))}

        {typeof rider?.latitude === 'number' && typeof rider?.longitude === 'number' && !isNaN(rider.latitude) && !isNaN(rider.longitude) && (
          <Marker
            coordinate={{
              latitude: rider.latitude,
              longitude: rider.longitude,
            }}
            anchor={{ x: 0.5, y: 1 }}
            zIndex={3}
          >
            <View style={{ transform: [{ rotate: `${rider?.heading || 0}deg` }] }}>
              <Image
                source={
                  vehicleType === "Tricycle"
                    ? require("@/assets/icons/auto_marker.png")
                    : require("@/assets/icons/auto_marker.png") // Default to Tricycle
                }
                style={{ height: 40, width: 40, resizeMode: "contain" }}
              />
            </View>
          </Marker>
        )}
      </MapView>

      {/* ── NEXT STOPS card strip ──────────────────────── */}
      <View style={{ position: 'absolute', bottom: 80, left: 0, right: 0, zIndex: 20 }}>
        <View style={{ paddingLeft: 14, paddingBottom: 6, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <MaterialCommunityIcons name="menu" size={16} color="#fff" />
          <CustomText fontFamily="Bold" fontSize={13} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 }}>NEXT STOPS</CustomText>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingLeft: 14, paddingRight: 14, gap: 10 }}
        >
          {sortedTargets.length === 0 ? (
            <View style={{
              backgroundColor: 'rgba(255,255,255,0.95)',
              borderRadius: 12, padding: 12, width: 160,
              shadowColor: '#000', shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.2, shadowRadius: 4, elevation: 4,
            }}>
              <CustomText fontSize={10} style={{ color: '#999' }}>No stops yet</CustomText>
            </View>
          ) : (
            sortedTargets
              .map((target, idx) => {
                const distKm = rider?.latitude && rider?.longitude
                  ? haversineKm(rider.latitude, rider.longitude, target.latitude, target.longitude)
                  : null;
                const isPrimary = idx === 0;
                return (
                  <View
                    key={`${target.id}-${target.type}-${idx}`}
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.97)',
                      borderRadius: 12,
                      padding: 10,
                      width: 140,
                      shadowColor: '#000',
                      shadowOffset: { width: 0, height: 2 },
                      shadowOpacity: 0.25,
                      shadowRadius: 4,
                      elevation: 5,
                      borderTopWidth: isPrimary ? 3 : 0,
                      borderTopColor: isPrimary ? '#e00' : 'transparent',
                    }}
                  >
                    {/* Badges */}
                    <View style={{ flexDirection: 'row', gap: 4, flexWrap: 'wrap', marginBottom: 4 }}>
                      {isPrimary && (
                        <View style={{ backgroundColor: '#4CAF50', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2 }}>
                          <CustomText fontFamily="Bold" fontSize={8} style={{ color: '#fff' }}>SMART PICK</CustomText>
                        </View>
                      )}
                      <View style={{ backgroundColor: '#FF6B35', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2 }}>
                        <CustomText fontFamily="Bold" fontSize={8} style={{ color: '#fff' }}>{target.type === 'DROP' ? 'DROPOFF' : 'PICKUP'}</CustomText>
                      </View>
                    </View>

                    {/* Name */}
                    <CustomText fontFamily="SemiBold" fontSize={11} numberOfLines={1}>
                      {target.passengerName}
                    </CustomText>

                    {/* Address */}
                    <CustomText fontSize={9} numberOfLines={2} style={{ color: '#555', marginTop: 2 }}>
                      {target.address}
                    </CustomText>

                    {/* Distance */}
                    {distKm !== null && (
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6, gap: 3 }}>
                        <MaterialCommunityIcons name="navigation" size={10} color={isPrimary ? '#e00' : '#888'} />
                        <CustomText fontFamily="SemiBold" fontSize={9} style={{ color: isPrimary ? '#e00' : '#888' }}>
                          {distKm < 1 ? `${(distKm * 1000).toFixed(0)} m` : `${distKm.toFixed(1)} km`}
                        </CustomText>
                      </View>
                    )}
                  </View>
                );
              })
          )}
        </ScrollView>
      </View>

      <TouchableOpacity style={mapStyles.gpsLiveButton} onPress={() => { }}>
        <CustomText fontFamily="SemiBold" fontSize={10}>
          Open Live GPS
        </CustomText>
        <FontAwesome6 name="location-arrow" size={RFValue(12)} color="#000" />
      </TouchableOpacity>

      <TouchableOpacity style={mapStyles.gpsButton} onPress={fitToMarkers}>
        <MaterialCommunityIcons
          name="crosshairs-gps"
          size={RFValue(16)}
          color="#3C75BE"
        />
      </TouchableOpacity>
    </View>
  );
};

export default memo(RiderLiveTracking);
