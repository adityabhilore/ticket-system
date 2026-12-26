import React, { createContext, useState, useEffect } from 'react';
import authService from '../services/authService';
import { connectRealtime, disconnectRealtime } from '../services/realtime';

export const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);

  // On mount, restore auth state from localStorage
  useEffect(() => {
    const storedToken = authService.getToken();
    const storedUser = authService.getStoredUser();

    if (storedToken && storedUser) {
      setToken(storedToken);
      setUser(storedUser);
    }

    setLoading(false);
  }, []);

  // Live updates run while someone is logged in
  useEffect(() => {
    if (!token) return undefined;
    connectRealtime();
    return disconnectRealtime;
  }, [token]);

  const login = async (email, password) => {
    try {
      const response = await authService.login(email, password);
      
      // authService.login returns response.data from axios
      // Backend response: { success, message, data: { token, user } }
      // So response here = { success, message, data: { token, user } }
      const tokenData = response.data?.token;
      const userData = response.data?.user;

      if (tokenData && userData) {
        setToken(tokenData);
        setUser(userData);
        return userData;
      } else {
        console.error('❌ Missing token or user:', { tokenData, userData });
        throw new Error('Failed to extract token or user from response');
      }
    } catch (error) {
      console.error('❌ Login error:', error);
      throw error;
    }
  };

  const logout = () => {
    authService.logout();
    setUser(null);
    setToken(null);
  };

  const updateUser = (nextUser) => {
    setUser(nextUser);
    localStorage.setItem('user', JSON.stringify(nextUser));
  };

  const value = {
    user,
    token,
    loading,
    login,
    logout,
    updateUser,
    isAuthenticated: !!token,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
