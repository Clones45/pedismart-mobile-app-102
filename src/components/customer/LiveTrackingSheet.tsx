import { View, Text, Image, TouchableOpacity, Alert } from "react-native";
import React, { FC, useState, useEffect } from "react";
import { useWS } from "@/service/WSProvider";
import { rideStyles } from "@/styles/rideStyles";
import { commonStyles } from "@/styles/commonStyles";
import CustomText from "../shared/CustomText";
import { vehicleIcons } from "@/utils/mapUtils";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { resetAndNavigate } from "@/utils/Helpers";
import PassengerIndicator from "../shared/PassengerIndicator";
import PassengerListModal from "../rider/PassengerListModal";
import { requestEarlyStop } from "@/service/rideService";

type VehicleType = "Tricycle"; // Commented out: "Single Motorcycle" | "Cab"

interface RideItem {
  _id: string;
  vehicle?: VehicleType;
  pickup?: { address: string };
  drop?: { address: string };
  fare?: number;
  otp?: string;
  rider: any;
  status: string;
}

const LiveTrackingSheet: FC<{ item: RideItem }> = ({ item }) => {
  const { emit } = useWS();
  const [showPassengerModal, setShowPassengerModal] = useState(false);
  
  // 2-minute timer for driver arrival
  const [startTimer] = useState(Date.now() + 120000); 
  const [timeLeft, setTimeLeft] = useState(120);

  useEffect(() => {
    if (item?.status !== "START") return;

    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.floor((startTimer - Date.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
        emit("cancelRide", item?._id);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [startTimer, item?.status, item?._id, emit]);

  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  const timeString = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

  console.log('LiveTrackingSheet rendered with item:', item);
  console.log('Item status:', item?.status);
  console.log('Item OTP:', item?.otp);

  return (
    <View>
      <View style={rideStyles?.headerContainer}>
        <View style={commonStyles.flexRowGap}>
          {item.vehicle && (
            <Image
              source={vehicleIcons[item.vehicle]?.icon}
              style={rideStyles.rideIcon}
            />
          )}
          <View>
            <CustomText fontSize={10}>
              {item?.status === "START"
                ? "Rider OTW to You..."
                : item?.status === "ARRIVED"
                ? "RIDE IN PROGRESS..."
                : "RIDE COMPLETED! 🎉"}
            </CustomText>

            {item?.status === "START" && (
              <CustomText fontFamily="Bold" fontSize={11} style={{ color: '#ff6b35', marginTop: 2 }}>
                Arrival expected in: {timeString}
              </CustomText>
            )}

            {item?.status === "START" && item?.otp && (
              <View style={{ 
                backgroundColor: '#ff6b35', 
                paddingHorizontal: 8, 
                paddingVertical: 4, 
                borderRadius: 6, 
                marginTop: 4 
              }}>
                <CustomText fontFamily="Bold" fontSize={14} style={{ color: 'white' }}>
                  OTP: {item.otp}
                </CustomText>
              </View>
            )}
            
            {item?.status === "START" && !item?.otp && (
              <CustomText fontSize={10} style={{ color: 'red' }}>
                Waiting for OTP...
              </CustomText>
            )}
          </View>
        </View>

        {item?.rider?.phone && (
          <CustomText fontSize={11} numberOfLines={1} fontFamily="Medium">
            {" "}
            {item?.rider?.phone &&
              item?.rider?.phone?.slice(0, 5) +
                " " +
                item?.rider?.phone?.slice(5)}
          </CustomText>
        )}
      </View>

      {/* Rider Name Display - Only show when ride is in progress */}
      {(item?.status === "START" || item?.status === "ARRIVED") && item?.rider && (
        <View style={{
          backgroundColor: '#2196F3',
          marginHorizontal: 10,
          marginTop: 10,
          paddingHorizontal: 14,
          paddingVertical: 10,
          borderRadius: 10,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.15,
          shadowRadius: 3.84,
          elevation: 3,
        }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
            <MaterialCommunityIcons name="account-circle" size={18} color="white" style={{ marginRight: 6 }} />
            <CustomText fontFamily="Bold" fontSize={11} style={{ color: 'white' }}>
              Your Rider
            </CustomText>
          </View>
          <CustomText fontFamily="SemiBold" fontSize={15} style={{ color: 'white' }}>
            {item.rider.firstName} {item.rider.lastName}
          </CustomText>
          {item.rider.vehicleType && (
            <CustomText fontSize={10} style={{ color: 'rgba(255,255,255,0.9)', marginTop: 2 }}>
              🏍️ {item.rider.vehicleType}
            </CustomText>
          )}
        </View>
      )}

      {/* Passenger Indicator - Show current passengers */}
      {(item?.status === "START" || item?.status === "ARRIVED") && (item as any)?.passengers && (
        <TouchableOpacity
          style={{
            backgroundColor: '#4CAF50',
            marginHorizontal: 10,
            marginTop: 10,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 10,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.15,
            shadowRadius: 3.84,
            elevation: 3,
          }}
          onPress={() => setShowPassengerModal(true)}
        >
          <PassengerIndicator
            currentCount={(item as any)?.currentPassengerCount || 1}
            maxCount={(item as any)?.maxPassengers || 6}
            size="medium"
            showLabel={true}
          />
          <CustomText fontSize={10} style={{ color: 'white', marginTop: 6, textAlign: 'center' }}>
            Tap to view all passengers
          </CustomText>
        </TouchableOpacity>
      )}

      {/* Early Drop Off Button - Moved up for visibility */}
      <View style={[rideStyles.bottomButtonContainer, { marginTop: 10 }]}>
        {(item?.status === "START" || item?.status === "ARRIVED") ? (
          <TouchableOpacity
            style={[rideStyles.cancelButton, { backgroundColor: '#ff9800' }]}
            onPress={async () => {
              Alert.alert(
                "End Ride Early?",
                "Are you sure you want to end this ride early and be dropped off here?",
                [
                  { text: "No", style: "cancel" },
                  { 
                    text: "Yes, Drop Me Off", 
                    style: "destructive",
                    onPress: async () => {
                      const loc = (item as any)?.riderLocation || { latitude: (item as any)?.drop?.latitude || 0, longitude: (item as any)?.drop?.longitude || 0 };
                      await requestEarlyStop(item?._id, loc);
                      Alert.alert("Requested", "The rider has been notified of your early drop-off request.");
                    }
                  }
                ]
              );
            }}
          >
            <CustomText style={[rideStyles.cancelButtonText, { color: '#fff', fontFamily: 'Bold' }]}>End Ride Early</CustomText>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={{ padding: 10 }}>
        <CustomText fontFamily="SemiBold" fontSize={12}>
          Location Details
        </CustomText>

        <View
          style={[
            commonStyles.flexRowGap,
            { marginVertical: 15, width: "90%" },
          ]}
        >
          <Image
            source={require("@/assets/icons/marker.png")}
            style={rideStyles.pinIcon}
          />
          <CustomText fontSize={10} numberOfLines={2}>
            {item?.pickup?.address}
          </CustomText>
        </View>

        <View style={[commonStyles.flexRowGap, { width: "90%" }]}>
          <Image
            source={require("@/assets/icons/drop_marker.png")}
            style={rideStyles.pinIcon}
          />
          <CustomText fontSize={10} numberOfLines={2}>
            {item?.drop?.address}
          </CustomText>
        </View>

        {/* COMMENTED OUT: Payment/Fare - Driver handles pricing manually
        <View style={{ marginVertical: 20 }}>
          <View style={[commonStyles.flexRowBetween]}>
            <View style={commonStyles.flexRow}>
              <MaterialCommunityIcons
                name="credit-card"
                size={24}
                color="black"
              />
              <CustomText
                style={{ marginLeft: 10 }}
                fontFamily="SemiBold"
                fontSize={12}
              >
                Payment
              </CustomText>
            </View>

            <CustomText fontFamily="SemiBold" fontSize={14}>
              ₱ {item.fare?.toFixed(2)}
            </CustomText>
          </View>

          <CustomText fontSize={10}>Payment via cash</CustomText>
        </View>
        */}
      </View>

      <View style={rideStyles.bottomButtonContainer}>
        {item?.status !== "START" && item?.status !== "ARRIVED" && (
          <TouchableOpacity
            style={rideStyles.cancelButton}
            onPress={() => {
              emit("cancelRide", item?._id);
            }}
          >
            <CustomText style={rideStyles.cancelButtonText}>Cancel</CustomText>
          </TouchableOpacity>
        )}


        <TouchableOpacity
          style={rideStyles.backButton2}
          onPress={() => {
            if (item?.status === "COMPLETED") {
              resetAndNavigate("/customer/home");
              return;
            }
          }}
        >
          <CustomText style={rideStyles.backButtonText}>Back</CustomText>
        </TouchableOpacity>
      </View>

      {/* Passenger List Modal (View Only for Customer) */}
      {(item as any)?.passengers && (
        <PassengerListModal
          visible={showPassengerModal}
          onClose={() => setShowPassengerModal(false)}
          passengers={(item as any)?.passengers || []}
          onUpdateStatus={() => {}}
          onRemovePassenger={() => {}}
          isRider={false}
        />
      )}
      
    </View>
  );
};

export default LiveTrackingSheet;
