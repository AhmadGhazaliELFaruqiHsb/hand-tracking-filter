"""Hand Tracking Filter: deteksi tangan + efek gestur dengan OpenCV."""
import os

os.environ.setdefault("OPENCV_VIDEOIO_MSMF_ENABLE_HW_TRANSFORMS", "0")  # cegah layar hitam di MSMF
os.environ.setdefault("OPENCV_LOG_LEVEL", "ERROR")                     # sembunyikan peringatan OpenCV
