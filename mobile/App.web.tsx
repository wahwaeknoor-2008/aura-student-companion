import React, { useEffect } from "react";
import { Text, View } from "react-native";

export default function App() {
  const url = process.env.EXPO_PUBLIC_WORKSPACE_URL || "http://localhost:3000";
  useEffect(() => {
    if (new URL(url).origin !== window.location.origin)
      window.location.replace(url);
  }, [url]);
  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#101117",
      }}
    >
      <Text style={{ color: "#e3d7f3" }}>Opening your AURA workspace…</Text>
    </View>
  );
}
