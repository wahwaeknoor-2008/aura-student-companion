import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Platform,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { WebView } from "react-native-webview";

const workspaceUrl = process.env.EXPO_PUBLIC_WORKSPACE_URL;
export default function App() {
  const browser = useRef<WebView>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (!canGoBack) return false;
        browser.current?.goBack();
        return true;
      },
    );
    return () => subscription.remove();
  }, [canGoBack]);
  return (
    <SafeAreaView style={styles.page}>
      <StatusBar style="light" />
      {workspaceUrl ? (
        <WebView
          key={retry}
          ref={browser}
          source={{ uri: workspaceUrl }}
          style={styles.page}
          originWhitelist={[new URL(workspaceUrl).origin]}
          onShouldStartLoadWithRequest={(request) =>
            request.url === "about:blank" ||
            new URL(request.url).origin === new URL(workspaceUrl).origin
          }
          onNavigationStateChange={(state) => setCanGoBack(state.canGoBack)}
          domStorageEnabled
          startInLoadingState
          renderLoading={() => (
            <View style={styles.center}>
              <ActivityIndicator size="large" color="#c5b1f2" />
            </View>
          )}
          renderError={() => (
            <View style={styles.center}>
              <Text style={styles.title}>Workspace unavailable</Text>
              <Text style={styles.help}>
                Check your connection and try again.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setRetry((n) => n + 1)}
              >
                <Text style={styles.action}>Try again</Text>
              </Pressable>
            </View>
          )}
        />
      ) : (
        <View style={styles.center}>
          <Text style={styles.title}>Connect your AURA workspace</Text>
          <Text style={styles.help}>
            Set EXPO_PUBLIC_WORKSPACE_URL to the HTTPS address of your AURA web
            app, then restart Expo.
          </Text>
        </View>
      )}
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: "#101117",
    paddingTop: Platform.OS === "android" ? 24 : 0,
  },
  center: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    backgroundColor: "#101117",
  },
  title: { color: "#f4efff", fontSize: 22, fontWeight: "600" },
  help: {
    color: "#b6afc3",
    marginTop: 12,
    lineHeight: 21,
    textAlign: "center",
  },
  action: { color: "#d4bdf7", padding: 12, fontWeight: "600" },
});
