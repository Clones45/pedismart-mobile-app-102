import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  TextInput,
  FlatList,
  Image,
} from "react-native";
import React, { FC, memo, useEffect, useRef, useState, useCallback, useMemo } from "react";
import MapView from "react-native-maps";
import { modalStyles } from "@/styles/modalStyles";
import { useUserStore } from "@/store/userStore";
import {
  getLatLong,
  getPlacesSuggestions,
  reverseGeocode,
} from "@/utils/mapUtils";
import LocationItem from "./LocationItem";
import * as Location from "expo-location";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { RFValue } from "react-native-responsive-fontsize";
import { customMapStyle, indiaIntialRegion } from "@/utils/CustomMap";
import { mapStyles } from "@/styles/mapStyles";

interface MapPickerModalProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  selectedLocation: {
    latitude: number;
    longitude: number;
    address: string;
  };
  onSelectLocation: (location: any) => void;
}

const MapPickerModal: FC<MapPickerModalProps> = ({
  visible,
  selectedLocation,
  onClose,
  title,
  onSelectLocation,
}) => {
  const mapRef = useRef<MapView>(null);
  const [text, setText] = useState("");
  const { location } = useUserStore();
  const [address, setAddress] = useState("");
  const [region, setRegion] = useState<any>(null);
  const [locations, setLocations] = useState([]);
  const [isLoadingAddress, setIsLoadingAddress] = useState(false);
  const textInputRef = useRef<TextInput>(null);
  const debounceTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const addressTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const fetchLocation = useCallback(async (query: string) => {
    if (query?.length > 3) {
      try {
        const data = await getPlacesSuggestions(query);
        setLocations(data || []);
      } catch (error) {
        console.error('Error fetching locations:', error);
        setLocations([]);
      }
    } else {
      setLocations([]);
    }
  }, []);

  const debouncedFetchLocation = useCallback((query: string) => {
    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
    }
    debounceTimeoutRef.current = setTimeout(() => {
      fetchLocation(query);
    }, 300);
  }, [fetchLocation]);

  useEffect(() => {
    if (selectedLocation?.latitude && selectedLocation?.longitude) {
      console.log('Setting selected location:', selectedLocation); // Debug log
      setAddress(selectedLocation?.address || "");
      const newRegion = {
        latitude: selectedLocation?.latitude,
        longitude: selectedLocation?.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      };
      setRegion(newRegion);

      // Animate to the selected location
      setTimeout(() => {
        if (mapRef?.current) {
          mapRef.current.animateToRegion(newRegion, 1000);
        }
      }, 500);
    } else {
      // Initialize with user's current location or default
      const defaultRegion = {
        latitude: location?.latitude ?? indiaIntialRegion?.latitude,
        longitude: location?.longitude ?? indiaIntialRegion?.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      };
      console.log('Setting default region:', defaultRegion); // Debug log
      setRegion(defaultRegion);
      
      // Get initial address for the default location
      if (defaultRegion.latitude && defaultRegion.longitude) {
        setIsLoadingAddress(true);
        reverseGeocode(defaultRegion.latitude, defaultRegion.longitude)
          .then(initialAddress => {
            setAddress(initialAddress || "Current location");
          })
          .catch(() => {
            setAddress("Current location");
          })
          .finally(() => {
            setIsLoadingAddress(false);
          });
      }
    }
  }, [selectedLocation, location]);

  const addLocation = useCallback(async (place_id: string) => {
    try {
      setIsLoadingAddress(true);
      const data = await getLatLong(place_id);
      if (data) {
        const newRegion = {
          latitude: data.latitude,
          longitude: data.longitude,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        };
        setRegion(newRegion);
        setAddress(data.address);
        
        // Animate map to new location
        mapRef?.current?.fitToCoordinates([{
          latitude: data.latitude,
          longitude: data.longitude,
        }], {
          edgePadding: { top: 50, right: 50, bottom: 50, left: 50 },
          animated: true,
        });
      }
    } catch (error) {
      console.error('Error adding location:', error);
    } finally {
      setIsLoadingAddress(false);
      textInputRef.current?.blur();
      setText("");
      setLocations([]);
    }
  }, []);

  const renderLocations = ({ item }: any) => {
    return (
      <LocationItem item={item} onPress={() => addLocation(item?.place_id)} />
    );
  };

  // Track the latest committed region so we can debounce rapid drags
  const lastRegionRef = useRef<any>(null);

  // Called continuously while the user is panning - show live feedback
  const handleRegionChange = useCallback(() => {
    setAddress("Drag to select location...");
  }, []);

  // Called once when the user lifts their finger / pan ends
  const handleRegionChangeComplete = useCallback(async (newRegion: any) => {
    // Store the region the user settled on
    lastRegionRef.current = newRegion;
    setRegion(newRegion);

    // Debounce: clear any previous pending lookup
    if (addressTimeoutRef.current) {
      clearTimeout(addressTimeoutRef.current);
    }

    setIsLoadingAddress(true);

    addressTimeoutRef.current = setTimeout(async () => {
      // Only resolve if the user hasn't moved again
      if (lastRegionRef.current !== newRegion) return;
      try {
        const addressResult = await reverseGeocode(
          newRegion.latitude,
          newRegion.longitude
        );
        setAddress(addressResult || "Address not found");
      } catch {
        setAddress("Unable to get address");
      } finally {
        setIsLoadingAddress(false);
      }
    }, 800);
  }, []);

  // handleRegionChange is now defined above with handleRegionChangeComplete

  const handleGpsButtonPress = useCallback(async () => {
    try {
      setIsLoadingAddress(true);
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === "granted") {
        try {
          const currentLocation = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          
          const newRegion = {
            latitude: currentLocation.coords.latitude,
            longitude: currentLocation.coords.longitude,
            latitudeDelta: 0.01,
            longitudeDelta: 0.01,
          };
          
          setRegion(newRegion);
          mapRef.current?.fitToCoordinates([{
            latitude: currentLocation.coords.latitude,
            longitude: currentLocation.coords.longitude,
        }], {
          edgePadding: { top: 50, right: 50, bottom: 50, left: 50 },
          animated: true,
        });
        
        // Get address for current location
        const address = await reverseGeocode(
          currentLocation.coords.latitude,
          currentLocation.coords.longitude
        );
        setAddress(address || "Current location");
        } catch (locationError) {
          console.log("Failed to get current location, using fallback:", locationError);
          // Use fallback location (Digos City, Davao Del Sur, Philippines)
          const fallbackRegion = {
            latitude: 6.7499,
            longitude: 125.3575,
            latitudeDelta: 0.01,
            longitudeDelta: 0.01,
          };
          setRegion(fallbackRegion);
          setAddress("Digos City, Davao Del Sur, Philippines (Fallback)");
        }
      } else {
        console.log("Location permission denied, using fallback");
        // Use fallback location
        const fallbackRegion = {
          latitude: 6.7499,
          longitude: 125.3575,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        };
        setRegion(fallbackRegion);
        setAddress("Digos City, Davao Del Sur, Philippines (Fallback)");
      }
    } catch (error) {
      console.log("Error getting location, using fallback:", error);
      // Use fallback location
      const fallbackRegion = {
        latitude: 6.7499,
        longitude: 125.3575,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      };
      setRegion(fallbackRegion);
      setAddress("Digos City, Davao Del Sur, Philippines (Fallback)");
    } finally {
      setIsLoadingAddress(false);
    }
  }, []);

  // Cleanup timeouts on unmount
  useEffect(() => {
    return () => {
      if (debounceTimeoutRef.current) {
        clearTimeout(debounceTimeoutRef.current);
      }
      if (addressTimeoutRef.current) {
        clearTimeout(addressTimeoutRef.current);
      }
    };
  }, []);

  return (
    <Modal
      animationType="slide"
      visible={visible}
      presentationStyle="formSheet"
      onRequestClose={onClose}
    >
      <View style={modalStyles?.modalContainer}>
        <Text style={modalStyles?.centerText}>Select {title}</Text>

        <TouchableOpacity onPress={onClose}>
          <Text style={modalStyles?.cancelButton}>Cancel</Text>
        </TouchableOpacity>

        <View style={modalStyles.searchContainer}>
          <Ionicons name="search-outline" size={RFValue(16)} color="#777" />
          <TextInput
            ref={textInputRef}
            style={modalStyles?.input}
            placeholder="Search address"
            placeholderTextColor="#aaa"
            value={text}
            onChangeText={(e) => {
              setText(e);
              debouncedFetchLocation(e);
            }}
          />
        </View>

        <View style={{ flex: 1, width: "100%", position: 'relative' }}>
          <MapView
            ref={mapRef}
            style={{ flex: 1 }}
            initialRegion={region ?? {
              latitude: location?.latitude ?? indiaIntialRegion?.latitude,
              longitude: location?.longitude ?? indiaIntialRegion?.longitude,
              latitudeDelta: 0.01,
              longitudeDelta: 0.01,
            }}
            showsMyLocationButton={false}
            showsCompass={false}
            showsIndoors={false}
            showsIndoorLevelPicker={false}
            showsTraffic={false}
            showsScale={false}
            showsBuildings={false}
            showsPointsOfInterest={false}
            customMapStyle={customMapStyle}
            showsUserLocation={true}
            scrollEnabled={true}
            zoomEnabled={true}
            pitchEnabled={false}
            rotateEnabled={false}
            onRegionChange={handleRegionChange}
            onRegionChangeComplete={handleRegionChangeComplete}
          />
          <View style={mapStyles.centerMarkerContainer} pointerEvents="none">
            <Image
              source={
                title == "drop"
                  ? require("@/assets/icons/drop_marker.png")
                  : require("@/assets/icons/marker.png")
              }
              style={mapStyles.marker}
            />
          </View>
          <TouchableOpacity
            style={mapStyles.gpsButton}
            onPress={handleGpsButtonPress}
          >
            <MaterialCommunityIcons
              name="crosshairs-gps"
              size={RFValue(16)}
              color="#3C75BE"
            />
          </TouchableOpacity>

          {/* Search Results Overlay */}
          {text !== "" && (
            <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'white', zIndex: 10 }}>
              <FlatList
                ListHeaderComponent={
                  <View>
                    {text.length > 4 ? null : (
                      <Text style={{ marginHorizontal: 16, marginTop: 10, color: '#666' }}>
                        Enter at least 4 characters to search
                      </Text>
                    )}
                  </View>
                }
                data={locations}
                renderItem={renderLocations}
                keyExtractor={(item: any) => item.place_id}
                initialNumToRender={5}
                windowSize={5}
                keyboardShouldPersistTaps="handled"
              />
            </View>
          )}
        </View>

            <View style={modalStyles?.footerContainer}>
              <Text style={modalStyles.addressText} numberOfLines={2}>
                {isLoadingAddress ? "Getting address..." : (address === "" ? "Tap and drag to select location" : address)}
              </Text>
              <View style={modalStyles.buttonContainer}>
                <TouchableOpacity
                  style={[
                    modalStyles.button,
                    (!region?.latitude || !region?.longitude) && 
                    { backgroundColor: '#ccc' }
                  ]}
                  disabled={!region?.latitude || !region?.longitude}
                  onPress={() => {
                    // Cancel any pending address fetch
                    if (addressTimeoutRef.current) {
                      clearTimeout(addressTimeoutRef.current);
                      addressTimeoutRef.current = null;
                    }
                    
                    console.log('Set Address pressed:', { region, address }); // Debug log
                    if (region?.latitude && region?.longitude) {
                      // If we're still loading an address or have a temporary message, get a fresh address
                      if (isLoadingAddress || !address || address === "Tap and drag to select location" || address === "Getting address...") {
                        // Show loading feedback
                        setIsLoadingAddress(true);
                        
                        // Force a final address lookup
                        reverseGeocode(region.latitude, region.longitude)
                          .then(finalAddress => {
                            onSelectLocation({
                              type: title,
                              latitude: region.latitude,
                              longitude: region.longitude,
                              address: finalAddress || "Selected location",
                            });
                            onClose();
                          })
                          .catch(() => {
                            // If reverse geocoding fails, still use the location with a generic address
                            onSelectLocation({
                              type: title,
                              latitude: region.latitude,
                              longitude: region.longitude,
                              address: "Selected location",
                            });
                            onClose();
                          });
                      } else {
                        // Use the existing address
                        onSelectLocation({
                          type: title,
                          latitude: region.latitude,
                          longitude: region.longitude,
                          address: address || "Selected location",
                        });
                        onClose();
                      }
                    }
                  }}
                >
                  <Text style={modalStyles.buttonText}>Set Address</Text>
                </TouchableOpacity>
              </View>
            </View>
      </View>
    </Modal>
  );
};

export default memo(MapPickerModal);
