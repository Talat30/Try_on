import cv2
import mediapipe as mp
import numpy as np
import os

mp_face_mesh = mp.solutions.face_mesh

# Load accessory images once
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
GLASSES_PATH = os.path.join(BASE_DIR, 'static', 'face', 'glasses.png')
HAT_PATH = os.path.join(BASE_DIR, 'static', 'face', 'hat.png')

glasses_img = cv2.imread(GLASSES_PATH, cv2.IMREAD_UNCHANGED)
hat_img = cv2.imread(HAT_PATH, cv2.IMREAD_UNCHANGED)

def overlay_transparent(background_img, overlay_img, x, y, overlay_size=None):
    """Overlay transparent PNG onto background_img at position (x,y) with optional size."""
    bg_img = background_img.copy()

    if overlay_size is not None:
        overlay_img = cv2.resize(overlay_img, overlay_size, interpolation=cv2.INTER_AREA)

    b, g, r, a = cv2.split(overlay_img)
    overlay_color = cv2.merge((b, g, r))

    mask = cv2.merge((a, a, a))

    h, w, _ = overlay_img.shape
    roi = bg_img[y:y+h, x:x+w]

    # Black-out the area of overlay in ROI
    img_bg = cv2.bitwise_and(roi, cv2.bitwise_not(mask))

    # Take only region of overlay from overlay image.
    img_fg = cv2.bitwise_and(overlay_color, mask)

    dst = cv2.add(img_bg, img_fg)
    bg_img[y:y+h, x:x+w] = dst

    return bg_img


def overlay_accessory_on_face(image_path, accessory, output_path):
    # Read image
    image = cv2.imread(image_path)
    if image is None:
        return False

    image_rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)

    with mp_face_mesh.FaceMesh(
        static_image_mode=True,
        max_num_faces=1,
        refine_landmarks=True,
        min_detection_confidence=0.5) as face_mesh:

        results = face_mesh.process(image_rgb)

        if not results.multi_face_landmarks:
            return False

        face_landmarks = results.multi_face_landmarks[0]

        ih, iw, _ = image.shape

        if accessory == 'glasses':
            # Approximate positions for glasses overlay
            # Use landmarks around eyes: left eye outer corner (33), right eye outer corner (263)
            left_eye = face_landmarks.landmark[33]
            right_eye = face_landmarks.landmark[263]

            # Calculate coordinates
            x1 = int(left_eye.x * iw) - 40
            x2 = int(right_eye.x * iw) + 40
            y1 = int(left_eye.y * ih) - 40
            y2 = y1 + (x2 - x1) // 2

            width = x2 - x1
            height = y2 - y1

            # Prevent out of bounds
            x1 = max(x1, 0)
            y1 = max(y1, 0)

            overlay_img = glasses_img
            if overlay_img is None:
                return False

            try:
                output_img = overlay_transparent(image, overlay_img, x1, y1, (width, height))
            except:
                return False

        elif accessory == 'hat':
            # Approximate positions for hat overlay
            # Use forehead landmark (10) and top of the head (not directly available)
            forehead = face_landmarks.landmark[10]

            x_center = int(forehead.x * iw)
            y_top = int(forehead.y * ih) - 150

            overlay_img = hat_img
            if overlay_img is None:
                return False

            # Resize hat width roughly to face width between points 234 and 454 (left cheek to right cheek)
            left_cheek = face_landmarks.landmark[234]
            right_cheek = face_landmarks.landmark[454]
            face_width = int((right_cheek.x - left_cheek.x) * iw)
            width = face_width + 100  # add some padding

            height = int(overlay_img.shape[0] * (width / overlay_img.shape[1]))

            x1 = x_center - width // 2
            y1 = max(y_top, 0)

            # Prevent out of bounds
            x1 = max(x1, 0)
            if y1 + height > ih:
                height = ih - y1

            try:
                output_img = overlay_transparent(image, overlay_img, x1, y1, (width, height))
            except:
                return False

        else:
            return False

        cv2.imwrite(output_path, output_img)
        return True