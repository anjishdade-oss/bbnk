import { configureStore, createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import apiClient from '../api/client';

const savedToken = localStorage.getItem('cr_sim_token');
const savedUser = localStorage.getItem('cr_sim_user');

export const loginUser = createAsyncThunk(
  'auth/loginUser',
  async (payload, { rejectWithValue }) => {
    try {
      const { data } = await apiClient.post('/auth/login', payload);
      localStorage.setItem('cr_sim_token', data.token);
      localStorage.setItem('cr_sim_user', JSON.stringify(data.user));
      return data;
    } catch (err) {
      return rejectWithValue(
        err.response?.data?.message || 'Unable to sign in. Please check your credentials.'
      );
    }
  }
);

export const registerUser = createAsyncThunk(
  'auth/registerUser',
  async (payload, { rejectWithValue }) => {
    try {
      const { data } = await apiClient.post('/auth/register', payload);
      localStorage.setItem('cr_sim_token', data.token);
      localStorage.setItem('cr_sim_user', JSON.stringify(data.user));
      return data;
    } catch (err) {
      return rejectWithValue(
        err.response?.data?.message || 'Unable to create your account. Please try again.'
      );
    }
  }
);

export const logoutUser = createAsyncThunk('auth/logoutUser', async () => {
  try {
    await apiClient.post('/auth/logout');
  } catch (err) {
    // Even if token already expired, clear local state cleanly
  } finally {
    localStorage.removeItem('cr_sim_token');
    localStorage.removeItem('cr_sim_user');
  }
});

export const fetchCurrentUser = createAsyncThunk(
  'auth/fetchCurrentUser',
  async (_, { rejectWithValue }) => {
    try {
      const { data } = await apiClient.get('/auth/me');
      localStorage.setItem('cr_sim_user', JSON.stringify(data.user));
      return data.user;
    } catch (err) {
      localStorage.removeItem('cr_sim_token');
      localStorage.removeItem('cr_sim_user');
      return rejectWithValue('Session expired');
    }
  }
);

const authSlice = createSlice({
  name: 'auth',
  initialState: {
    token: savedToken || null,
    user: savedUser ? JSON.parse(savedUser) : null,
    loading: false,
    error: null,
  },
  reducers: {
    logout(state) {
      state.token = null;
      state.user = null;
      state.error = null;
      localStorage.removeItem('cr_sim_token');
      localStorage.removeItem('cr_sim_user');
    },
    clearAuthError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loginUser.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.loading = false;
        state.token = action.payload.token;
        state.user = action.payload.user;
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(registerUser.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(registerUser.fulfilled, (state, action) => {
        state.loading = false;
        state.token = action.payload.token;
        state.user = action.payload.user;
      })
      .addCase(registerUser.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(fetchCurrentUser.fulfilled, (state, action) => {
        state.user = action.payload;
      })
      .addCase(fetchCurrentUser.rejected, (state) => {
        state.token = null;
        state.user = null;
      })
      .addCase(logoutUser.fulfilled, (state) => {
        state.token = null;
        state.user = null;
        state.error = null;
      });
  },
});

const uiSlice = createSlice({
  name: 'ui',
  initialState: {
    sidebarCollapsed: false,
    notificationDrawerOpen: false,
    toast: null,
  },
  reducers: {
    toggleSidebar(state) {
      state.sidebarCollapsed = !state.sidebarCollapsed;
    },
    setNotificationDrawerOpen(state, action) {
      state.notificationDrawerOpen = action.payload;
    },
    showToast(state, action) {
      state.toast = {
        id: Date.now(),
        type: action.payload.type || 'info',
        title: action.payload.title,
        message: action.payload.message,
      };
    },
    clearToast(state) {
      state.toast = null;
    },
  },
});

export const { logout, clearAuthError } = authSlice.actions;
export const { toggleSidebar, setNotificationDrawerOpen, showToast, clearToast } =
  uiSlice.actions;

export const store = configureStore({
  reducer: {
    auth: authSlice.reducer,
    ui: uiSlice.reducer,
  },
});
