import React, { Component, ErrorInfo, ReactNode } from "react";
import { View, Text, ScrollView, SafeAreaView, TouchableOpacity } from "react-native";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
    this.setState({ error, errorInfo });
  }

  public render() {
    if (this.state.hasError) {
      return (
        <SafeAreaView style={{ flex: 1, backgroundColor: "#B00020" }}>
          <ScrollView contentContainerStyle={{ padding: 20 }}>
            <Text style={{ fontSize: 24, color: "white", fontWeight: "bold", marginBottom: 10 }}>
              Fatal App Error
            </Text>
            <Text style={{ color: "white", marginBottom: 20 }}>
              Please send a screenshot of this entire screen to your developer.
            </Text>
            
            <Text style={{ fontSize: 16, color: "#FFD54F", fontWeight: "bold", marginTop: 10 }}>Error Message:</Text>
            <Text style={{ color: "white", fontFamily: "monospace", backgroundColor: "rgba(0,0,0,0.3)", padding: 10 }}>
              {this.state.error?.message || "Unknown Error"}
            </Text>

            <Text style={{ fontSize: 16, color: "#FFD54F", fontWeight: "bold", marginTop: 20 }}>Component Stack:</Text>
            <Text style={{ color: "white", fontFamily: "monospace", fontSize: 10, backgroundColor: "rgba(0,0,0,0.3)", padding: 10 }}>
              {this.state.errorInfo?.componentStack || "No stack trace"}
            </Text>
            
            <TouchableOpacity 
              style={{ backgroundColor: "white", padding: 15, borderRadius: 8, marginTop: 30, alignItems: "center" }}
              onPress={() => this.setState({ hasError: false, error: null, errorInfo: null })}
            >
              <Text style={{ color: "#B00020", fontWeight: "bold" }}>Try to recover</Text>
            </TouchableOpacity>
          </ScrollView>
        </SafeAreaView>
      );
    }

    return this.props.children;
  }
}
