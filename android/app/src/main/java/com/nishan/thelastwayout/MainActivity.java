package com.nishan.thelastwayout;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        keepAwake();
    }

    @Override
    protected void onResume() {
        super.onResume();
        // OEM skins can clear the flag on window recreation / resume.
        keepAwake();
    }

    private void keepAwake() {
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
}
