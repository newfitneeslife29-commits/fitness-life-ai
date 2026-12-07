package com.fitnesslife.app;

import android.os.Bundle;
import com.facebook.FacebookSdk;
import com.facebook.appevents.AppEventsConstants;
import com.facebook.appevents.AppEventsLogger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Tells Meta that someone created an account (the standard "Complete
// registration" event), so the ads can count registrations and not only
// installs. Does nothing when the build has no Meta client token (SDK off).
@CapacitorPlugin(name = "MetaEvents")
public class MetaEventsPlugin extends Plugin {

    @PluginMethod
    public void registered(PluginCall call) {
        try {
            if (FacebookSdk.isInitialized()) {
                Bundle params = new Bundle();
                params.putString(AppEventsConstants.EVENT_PARAM_REGISTRATION_METHOD, call.getString("method", "email"));
                AppEventsLogger.newLogger(getContext()).logEvent(AppEventsConstants.EVENT_NAME_COMPLETED_REGISTRATION, params);
            }
        } catch (Exception ignored) {
            // Measurement only: never in the way of the app.
        }
        call.resolve();
    }
}
