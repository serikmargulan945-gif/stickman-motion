package dev.stickman.instanthmr;

import android.content.Context;
import android.opengl.GLES20;
import android.opengl.GLSurfaceView;
import android.opengl.Matrix;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.nio.ShortBuffer;
import java.util.Arrays;

import javax.microedition.khronos.egl.EGLConfig;
import javax.microedition.khronos.opengles.GL10;

/**
 * Full-size wooden artist mannequin driven by MediaPipe's hip-relative world landmarks.
 * The live camera is displayed separately as a small picture-in-picture.
 */
public final class PoseMannequinGLView extends GLSurfaceView {
    private final MannequinRenderer mannequinRenderer;

    public PoseMannequinGLView(Context context) {
        super(context);
        setEGLContextClientVersion(2);
        setEGLConfigChooser(8, 8, 8, 8, 16, 0);
        // Keep the GL surface behind ordinary overlay views so the camera PiP can sit above it.
        setZOrderOnTop(false);
        getHolder().setFormat(android.graphics.PixelFormat.TRANSLUCENT);
        mannequinRenderer = new MannequinRenderer();
        setRenderer(mannequinRenderer);
        setRenderMode(GLSurfaceView.RENDERMODE_WHEN_DIRTY);
    }

    public void setPose(float[] worldXyz, float[] visibility) {
        mannequinRenderer.setPose(worldXyz, visibility);
        requestRender();
    }

    public void clearPose() {
        mannequinRenderer.clearPose();
        requestRender();
    }

    private static final class MannequinRenderer implements Renderer {
        private static final int[][] LINKS = {
                {11,12},{11,13},{13,15},{12,14},{14,16},
                {11,23},{12,24},{23,24},
                {23,25},{25,27},{27,29},{29,31},
                {24,26},{26,28},{28,30},{30,32}
        };
        private final float[] projection = new float[16];
        private final float[] view = new float[16];
        private final float[] viewProjection = new float[16];
        private final float[] model = new float[16];
        private final float[] mvp = new float[16];
        private final float[] points = new float[99];
        private final float[] visibility = new float[33];
        private volatile float[] incomingWorld;
        private volatile float[] incomingVisibility;
        private volatile boolean hasPose;
        private int program;
        private int positionHandle;
        private int mvpHandle;
        private int colorHandle;
        private Mesh sphere;
        private Mesh cylinder;
        private Mesh torsoMesh;
        private Mesh limbMesh;
        private float smoothedHeadRoll;
        private float smoothedHeadYaw;
        private float smoothedHeadX, smoothedHeadY, smoothedHeadZ;
        private boolean hasSmoothedHeadRotation;

        void setPose(float[] world, float[] visible) {
            if (world == null || world.length != 99 || visible == null || visible.length != 33) {
                clearPose();
                return;
            }
            incomingWorld = world.clone();
            incomingVisibility = visible.clone();
            hasPose = true;
        }

        void clearPose() {
            hasPose = false;
            incomingWorld = null;
            incomingVisibility = null;
            hasSmoothedHeadRotation = false;
        }

        @Override public void onSurfaceCreated(GL10 gl, EGLConfig config) {
            GLES20.glClearColor(0.025f, 0.045f, 0.075f, 0.92f);
            GLES20.glEnable(GLES20.GL_DEPTH_TEST);
            GLES20.glEnable(GLES20.GL_BLEND);
            GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA);
            program = createProgram(
                    "attribute vec3 aPosition; uniform mat4 uMvp; void main(){ gl_Position=uMvp*vec4(aPosition,1.0); }",
                    "precision mediump float; uniform vec4 uColor; void main(){ gl_FragColor=uColor; }");
            positionHandle = GLES20.glGetAttribLocation(program, "aPosition");
            mvpHandle = GLES20.glGetUniformLocation(program, "uMvp");
            colorHandle = GLES20.glGetUniformLocation(program, "uColor");
            sphere = Mesh.sphere(12, 18);
            cylinder = Mesh.cylinder(18);
            torsoMesh = Mesh.taperedTorso(24);
            limbMesh = Mesh.taperedLimb(18);
            Matrix.setLookAtM(view, 0, 0f, 0f, 6f, 0f, 0f, 0f, 0f, 1f, 0f);
        }

        @Override public void onSurfaceChanged(GL10 gl, int width, int height) {
            GLES20.glViewport(0, 0, width, height);
            float aspect = width / (float) Math.max(1, height);
            // Preserve enough vertical room for the complete mannequin in both
            // orientations. Landscape gains horizontal space from the wider aspect
            // ratio instead of zooming in and clipping the head or feet.
            float halfHeight = 2.15f;
            float halfWidth = halfHeight * aspect;
            Matrix.orthoM(projection, 0, -halfWidth, halfWidth,
                    -halfHeight, halfHeight, 1f, 12f);
            Matrix.multiplyMM(viewProjection, 0, projection, 0, view, 0);
        }

        @Override public void onDrawFrame(GL10 gl) {
            GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT | GLES20.GL_DEPTH_BUFFER_BIT);
            if (!hasPose || program == 0) return;
            float[] world = incomingWorld;
            float[] visible = incomingVisibility;
            if (world == null || visible == null) return;
            System.arraycopy(visible, 0, visibility, 0, 33);

            PoseWorldMapper.centerAndScale(world, points, 1.8f);

            GLES20.glUseProgram(program);
            // Head center is estimated from the ears, not the nose landmark.
            // The nose is a facial point and placing the skull there makes the head look low.
            drawHeadAndNeck();

            // Overlapping pose-driven volumes form one continuous chest, waist and pelvis.
            if (valid(11) && valid(12) && valid(23) && valid(24)) {
                float lx = points[33], ly = points[34], lz = points[35];
                float rx = points[36], ry = points[37], rz = points[38];
                float lhipX = points[69], lhipY = points[70], lhipZ = points[71];
                float rhipX = points[72], rhipY = points[73], rhipZ = points[74];
                float sx = (lx + rx) * 0.5f;
                float sy = (ly + ry) * 0.5f;
                float sz = (lz + rz) * 0.5f;
                float hx = (lhipX + rhipX) * 0.5f;
                float hy = (lhipY + rhipY) * 0.5f;
                float hz = (lhipZ + rhipZ) * 0.5f;
                float shoulderSpan = distance(lx, ly, lz, rx, ry, rz);
                float hipSpan = distance(lhipX, lhipY, lhipZ, rhipX, rhipY, rhipZ);
                float torsoWidth = MannequinProportions.torsoHalfWidth(shoulderSpan);
                float pelvisWidth = MannequinProportions.pelvisHalfWidth(hipSpan);
                float pelvisScale = MannequinProportions.pelvisScaleForTorso(
                        torsoWidth, pelvisWidth);
                float torsoDepth = torsoWidth * 0.58f;
                // One tapered mesh creates a continuous wooden chest, waist and pelvis.
                // Keep its upper scale tied to shoulder width: using max(chest, pelvis)
                // here made the whole chest too broad when the hips were wider.
                // The mesh's lower rings provide the natural pelvis flare.
                drawTorsoBetween(sx, sy, sz, hx, hy, hz,
                        torsoWidth, torsoDepth, pelvisScale, 0.78f, 0.59f, 0.37f);
            }

            for (int[] link : LINKS) {
                int a = link[0], b = link[1];
                // The torso and pelvis are rendered as continuous volumes above.
                if ((a == 11 && b == 23) || (a == 12 && b == 24) || (a == 23 && b == 24)) continue;
                if (valid(a) && valid(b)) {
                    float radius = MannequinProportions.boneRadius(a, b);
                    drawBone(a, b, radius, 0.72f, 0.53f, 0.32f, 1f);
                }
            }
            drawHandsAndFeet();

            // Exposed wooden articulation caps at shoulders, elbows, wrists,
            // hips, knees and ankles make the figure read as a jointed artist mannequin.
            int[] bodyJoints = {11,12,13,14,15,16,23,24,25,26,27,28,29,30,31,32};
            for (int index : bodyJoints) {
                if (valid(index)) {
                    int o = index * 3;
                    float radius = MannequinProportions.jointRadius(index);
                    float depthScale = (index == 11 || index == 12 || index == 23 || index == 24)
                            ? 0.88f : 0.92f;
                    drawSphere(points[o], points[o+1], points[o+2],
                            radius, radius, radius * depthScale,
                            0.66f, 0.43f, 0.25f, 1f);
                }
            }
        }

        private void drawHandsAndFeet() {
            // Build a palm from the wrist and the spread of thumb/index/pinky landmarks.
            drawPalm(15, 19, 17, 21);
            drawPalm(16, 20, 18, 22);
            // Feet extend from heel toward the foot-index landmark.
            if (valid(29) && valid(31)) drawOrientedVolume(29, 31, 0.078f, 0.12f, 0.052f);
            if (valid(30) && valid(32)) drawOrientedVolume(30, 32, 0.078f, 0.12f, 0.052f);
        }

        private void drawPalm(int wrist, int index, int pinky, int thumb) {
            if (!valid(wrist)) return;
            // Pose 33 hand points can disappear when fingers overlap or turn away
            // from the camera. Keep a simple wooden palm attached to the wrist
            // using the forearm direction rather than making the hand vanish.
            if (!valid(index) || !valid(pinky) || !valid(thumb)) {
                int elbow = wrist == 15 ? 13 : 14;
                int w = wrist * 3;
                if (valid(elbow)) {
                    int e = elbow * 3;
                    float dx = points[w] - points[e];
                    float dy = points[w+1] - points[e+1];
                    float dz = points[w+2] - points[e+2];
                    float length = (float)Math.sqrt(dx*dx + dy*dy + dz*dz);
                    if (Float.isFinite(length) && length > 0.015f) {
                        float scale = 0.16f / length;
                        drawOrientedVolumeBetween(points[w], points[w+1], points[w+2],
                                points[w] + dx * scale, points[w+1] + dy * scale,
                                points[w+2] + dz * scale, 0.052f, 0.085f, 0.043f);
                        return;
                    }
                }
                drawSphere(points[w], points[w+1], points[w+2],
                        0.052f, 0.075f, 0.043f, 0.78f, 0.59f, 0.36f, 1f);
                return;
            }
            int w = wrist * 3, i = index * 3, p = pinky * 3, t = thumb * 3;
            float tipX = (points[i] + points[p] + points[t]) / 3f;
            float tipY = (points[i+1] + points[p+1] + points[t+1]) / 3f;
            float tipZ = (points[i+2] + points[p+2] + points[t+2]) / 3f;
            float dx = tipX - points[w], dy = tipY - points[w+1], dz = tipZ - points[w+2];
            float length = (float)Math.sqrt(dx*dx + dy*dy + dz*dz);
            float spread = distance(points[i], points[i+1], points[i+2],
                    points[p], points[p+1], points[p+2]);
            if (!Float.isFinite(length) || length < 0.015f) return;
            float width = Math.max(0.045f, Math.min(0.095f, spread * 0.72f));
            drawOrientedVolumeBetween(points[w], points[w+1], points[w+2],
                    tipX, tipY, tipZ, width, length * 0.48f, width * 0.58f);
        }

        private void drawOrientedVolume(int a, int b, float radius, float halfLength,
                                        float depth) {
            int ao = a * 3, bo = b * 3;
            drawOrientedVolumeBetween(points[ao], points[ao+1], points[ao+2],
                    points[bo], points[bo+1], points[bo+2], radius, halfLength, depth);
        }

        private void drawOrientedVolumeBetween(float ax, float ay, float az,
                                               float bx, float by, float bz,
                                               float radius, float halfLength, float depth) {
            float dx = bx - ax, dy = by - ay, dz = bz - az;
            float length = (float)Math.sqrt(dx*dx + dy*dy + dz*dz);
            if (!Float.isFinite(length) || length < 0.015f) return;

            Matrix.setIdentityM(model, 0);
            Matrix.translateM(model, 0, (ax+bx)*0.5f, (ay+by)*0.5f, (az+bz)*0.5f);
            float axisX = dz, axisZ = -dx;
            float axisLength = (float)Math.sqrt(axisX*axisX + axisZ*axisZ);
            if (axisLength > 0.0001f) {
                float dot = Math.max(-1f, Math.min(1f, dy / length));
                Matrix.rotateM(model, 0, (float)Math.toDegrees(Math.acos(dot)),
                        axisX/axisLength, 0f, axisZ/axisLength);
            } else if (dy < 0f) {
                Matrix.rotateM(model, 0, 180f, 1f, 0f, 0f);
            }
            Matrix.scaleM(model, 0, radius, Math.max(halfLength, length * 0.5f),
                    depth);
            drawMesh(sphere, 0.78f, 0.59f, 0.36f, 1f);
        }

        private void drawHeadAndNeck() {
            boolean leftEar = valid(7);
            boolean rightEar = valid(8);
            boolean nose = valid(0);
            boolean shoulders = valid(11) && valid(12);

            // Keep landmark offsets in method scope: they are also used below
            // when estimating head roll and yaw.
            final int leftEarOffset = 7 * 3;
            final int rightEarOffset = 8 * 3;
            float hx, hy, hz;
            if (leftEar && rightEar) {
                // MediaPipe ear landmarks are 7 and 8. Indices 21 and 22 are hand landmarks.
                hx = (points[leftEarOffset] + points[rightEarOffset]) * 0.5f;
                hy = (points[leftEarOffset + 1] + points[rightEarOffset + 1]) * 0.5f;
                hz = (points[leftEarOffset + 2] + points[rightEarOffset + 2]) * 0.5f;
            } else if (nose) {
                hx = points[0];
                hy = points[1] + 0.13f;
                hz = points[2];
            } else {
                return;
            }

            // Rotate the oval wooden head with the ear-to-ear axis so it follows
            // visible head roll instead of remaining rigidly upright.
            float headRoll = 0f;
            if (leftEar && rightEar) {
                float earDx = points[rightEarOffset] - points[leftEarOffset];
                float earDy = points[rightEarOffset + 1] - points[leftEarOffset + 1];
                if (Float.isFinite(earDx) && Float.isFinite(earDy)
                        && Math.abs(earDx) + Math.abs(earDy) > 0.0001f) {
                    headRoll = (float)Math.toDegrees(Math.atan2(earDy, earDx));
                }
            }
            // Estimate head yaw from the nose offset relative to the ear midpoint.
            // Clamp the estimate because a single RGB camera cannot measure hidden-side rotation exactly.
            float headYaw = 0f;
            if (leftEar && rightEar && nose) {
                float earSpan = (float)Math.sqrt(
                        (points[rightEarOffset] - points[leftEarOffset])
                                * (points[rightEarOffset] - points[leftEarOffset])
                        + (points[rightEarOffset + 1] - points[leftEarOffset + 1])
                                * (points[rightEarOffset + 1] - points[leftEarOffset + 1]));
                float noseOffset = points[0] - hx;
                if (Float.isFinite(earSpan) && earSpan > 0.015f
                        && Float.isFinite(noseOffset)) {
                    float normalizedOffset = noseOffset / earSpan;
                    headYaw = Math.max(-28f, Math.min(28f, normalizedOffset * 55f));
                }
            }
            // Smooth head position as well as its rotation to prevent visible jitter
            // when ear/nose landmarks move by a few pixels between inference frames.
            if (!hasSmoothedHeadRotation) {
                smoothedHeadRoll = headRoll;
                smoothedHeadYaw = headYaw;
                smoothedHeadX = hx;
                smoothedHeadY = hy;
                smoothedHeadZ = hz;
                hasSmoothedHeadRotation = true;
            } else {
                smoothedHeadRoll = smoothAngle(smoothedHeadRoll, headRoll, 0.38f);
                smoothedHeadYaw = smoothAngle(smoothedHeadYaw, headYaw, 0.38f);
                smoothedHeadX += (hx - smoothedHeadX) * 0.42f;
                smoothedHeadY += (hy - smoothedHeadY) * 0.42f;
                smoothedHeadZ += (hz - smoothedHeadZ) * 0.42f;
            }
            Matrix.setIdentityM(model, 0);
            Matrix.translateM(model, 0, smoothedHeadX, smoothedHeadY, smoothedHeadZ);
            Matrix.rotateM(model, 0, smoothedHeadRoll, 0f, 0f, 1f);
            Matrix.rotateM(model, 0, smoothedHeadYaw, 0f, 1f, 0f);
            Matrix.scaleM(model, 0, 0.17f, 0.22f, 0.16f);
            drawMesh(sphere, 0.84f, 0.68f, 0.46f, 1f);

            if (shoulders) {
                float sx = (points[33] + points[36]) * 0.5f;
                float sy = (points[34] + points[37]) * 0.5f;
                float sz = (points[35] + points[38]) * 0.5f;
                float neckTopY = hy - 0.17f;
                drawBoneBetween(sx, sy, sz, hx, neckTopY, hz,
                        0.075f, 0.12f, 0.67f, 0.47f, 0.27f);
            }
        }

        private float smoothAngle(float current, float target, float alpha) {
            float delta = ((target - current + 540f) % 360f) - 180f;
            return current + delta * alpha;
        }

        private float distance(float ax, float ay, float az,
                               float bx, float by, float bz) {
            float dx = bx - ax, dy = by - ay, dz = bz - az;
            return (float)Math.sqrt(dx * dx + dy * dy + dz * dz);
        }

        private boolean valid(int index) {
            int o = index * 3;
            return visibility[index] >= 0.25f
                    && Float.isFinite(points[o]) && Float.isFinite(points[o+1])
                    && Float.isFinite(points[o+2]);
        }

        private void drawSphere(float x, float y, float z, float sx, float sy, float sz,
                                float red, float green, float blue, float alpha) {
            Matrix.setIdentityM(model, 0);
            Matrix.translateM(model, 0, x, y, z);
            Matrix.scaleM(model, 0, sx, sy, sz);
            drawMesh(sphere, red, green, blue, alpha);
        }

        private void drawTorsoBetween(float ax, float ay, float az,
                                      float bx, float by, float bz,
                                      float width, float depth, float pelvisScale,
                                      float red, float green, float blue) {
            float dx = bx - ax, dy = by - ay, dz = bz - az;
            float length = (float)Math.sqrt(dx*dx + dy*dy + dz*dz);
            if (!Float.isFinite(length) || length < 0.08f) return;
            Matrix.setIdentityM(model, 0);
            Matrix.translateM(model, 0, (ax+bx)*0.5f, (ay+by)*0.5f, (az+bz)*0.5f);
            float axisX = dz, axisZ = -dx;
            float axisLength = (float)Math.sqrt(axisX*axisX + axisZ*axisZ);
            if (axisLength > 0.0001f) {
                float dot = Math.max(-1f, Math.min(1f, dy / length));
                Matrix.rotateM(model, 0, (float)Math.toDegrees(Math.acos(dot)),
                        axisX/axisLength, 0f, axisZ/axisLength);
            } else if (dy < 0f) {
                Matrix.rotateM(model, 0, 180f, 1f, 0f, 0f);
            }
            Matrix.scaleM(model, 0, width, length * 0.58f, depth);
            // Keep the chest tied to shoulder width while smoothly reshaping
            // only the bottom two torso rings from the measured hip span.
            torsoMesh.setPelvisScale(pelvisScale);
            drawMesh(torsoMesh, red, green, blue, 1f);
        }

        private void drawOrientedEllipsoidBetween(float ax, float ay, float az,
                                                    float bx, float by, float bz,
                                                    float radius, float depth,
                                                    float red, float green, float blue) {
            float dx = bx - ax, dy = by - ay, dz = bz - az;
            float length = (float)Math.sqrt(dx*dx + dy*dy + dz*dz);
            if (!Float.isFinite(length) || length < 0.03f) return;
            Matrix.setIdentityM(model, 0);
            Matrix.translateM(model, 0, (ax+bx)*0.5f, (ay+by)*0.5f, (az+bz)*0.5f);
            float axisX = dz, axisZ = -dx;
            float axisLength = (float)Math.sqrt(axisX*axisX + axisZ*axisZ);
            if (axisLength > 0.0001f) {
                float dot = Math.max(-1f, Math.min(1f, dy / length));
                Matrix.rotateM(model, 0, (float)Math.toDegrees(Math.acos(dot)),
                        axisX/axisLength, 0f, axisZ/axisLength);
            } else if (dy < 0f) {
                Matrix.rotateM(model, 0, 180f, 1f, 0f, 0f);
            }
            Matrix.scaleM(model, 0, radius, length * 0.58f, depth);
            drawMesh(sphere, red, green, blue, 1f);
        }

        private void drawBone(int a, int b, float radius, float red, float green,
                              float blue, float alpha) {
            int ao = a * 3, bo = b * 3;
            drawBoneBetween(points[ao], points[ao+1], points[ao+2],
                    points[bo], points[bo+1], points[bo+2],
                    radius, red, green, blue, alpha);
        }

        private void drawBoneBetween(float ax, float ay, float az,
                                     float bx, float by, float bz,
                                     float radius, float red, float green,
                                     float blue, float alpha) {
            float dx = bx - ax, dy = by - ay, dz = bz - az;
            float length = (float)Math.sqrt(dx*dx + dy*dy + dz*dz);
            if (!Float.isFinite(length) || length < 0.015f) return;
            Matrix.setIdentityM(model, 0);
            Matrix.translateM(model, 0, (ax+bx)*0.5f, (ay+by)*0.5f, (az+bz)*0.5f);
            float axisX = dz, axisZ = -dx;
            float axisLength = (float)Math.sqrt(axisX*axisX + axisZ*axisZ);
            if (axisLength > 0.0001f) {
                float dot = Math.max(-1f, Math.min(1f, dy / length));
                Matrix.rotateM(model, 0, (float)Math.toDegrees(Math.acos(dot)),
                        axisX/axisLength, 0f, axisZ/axisLength);
            } else if (dy < 0f) {
                Matrix.rotateM(model, 0, 180f, 1f, 0f, 0f);
            }
            // taperedLimb spans local Y=-0.5..0.5, so scale to the measured segment length.
            Matrix.scaleM(model, 0, radius, length * 1.08f, radius);
            // Tapered lathe profile gives each wooden limb a broad center and rounded ends.
            drawMesh(limbMesh, red, green, blue, alpha);
        }

        private void drawMesh(Mesh mesh, float red, float green, float blue, float alpha) {
            Matrix.multiplyMM(mvp, 0, viewProjection, 0, model, 0);
            GLES20.glUniformMatrix4fv(mvpHandle, 1, false, mvp, 0);
            GLES20.glUniform4f(colorHandle, red, green, blue, alpha);
            mesh.draw(positionHandle);
        }

        private int createProgram(String vertexSource, String fragmentSource) {
            int vertex = compileShader(GLES20.GL_VERTEX_SHADER, vertexSource);
            int fragment = compileShader(GLES20.GL_FRAGMENT_SHADER, fragmentSource);
            int result = GLES20.glCreateProgram();
            GLES20.glAttachShader(result, vertex);
            GLES20.glAttachShader(result, fragment);
            GLES20.glLinkProgram(result);
            int[] status = new int[1];
            GLES20.glGetProgramiv(result, GLES20.GL_LINK_STATUS, status, 0);
            if (status[0] == 0) {
                String error = GLES20.glGetProgramInfoLog(result);
                GLES20.glDeleteProgram(result);
                throw new IllegalStateException("GL program link failed: " + error);
            }
            GLES20.glDeleteShader(vertex);
            GLES20.glDeleteShader(fragment);
            return result;
        }

        private int compileShader(int type, String source) {
            int shader = GLES20.glCreateShader(type);
            GLES20.glShaderSource(shader, source);
            GLES20.glCompileShader(shader);
            int[] status = new int[1];
            GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, status, 0);
            if (status[0] == 0) {
                String error = GLES20.glGetShaderInfoLog(shader);
                GLES20.glDeleteShader(shader);
                throw new IllegalStateException("GL shader compile failed: " + error);
            }
            return shader;
        }
    }

    private static final class Mesh {
        final FloatBuffer vertices;
        final ShortBuffer indices;
        final int indexCount;
        final float[] baseVertices;
        final int torsoSlices;

        Mesh(float[] vertexData, short[] indexData) {
            this(vertexData, indexData, 0);
        }

        Mesh(float[] vertexData, short[] indexData, int torsoSlices) {
            this.torsoSlices = torsoSlices;
            this.baseVertices = vertexData.clone();
            vertices = ByteBuffer.allocateDirect(vertexData.length * 4)
                    .order(ByteOrder.nativeOrder()).asFloatBuffer();
            vertices.put(vertexData).position(0);
            indices = ByteBuffer.allocateDirect(indexData.length * 2)
                    .order(ByteOrder.nativeOrder()).asShortBuffer();
            indices.put(indexData).position(0);
            indexCount = indexData.length;
        }

        void setPelvisScale(float scale) {
            if (torsoSlices <= 0) return;
            float safeScale = Math.max(0.65f, Math.min(1.35f, scale));
            int verticesPerRing = torsoSlices + 1;
            // Ring 4 transitions into the pelvis; ring 5 reaches the measured hip width.
            for (int ring = 0; ring < 6; ring++) {
                float blend = ring < 4 ? 0f : (ring == 4 ? 0.55f : 1f);
                float ringScale = 1f + (safeScale - 1f) * blend;
                for (int slice = 0; slice < verticesPerRing; slice++) {
                    int offset = (ring * verticesPerRing + slice) * 3;
                    vertices.put(offset, baseVertices[offset] * ringScale);
                    vertices.put(offset + 1, baseVertices[offset + 1]);
                    vertices.put(offset + 2, baseVertices[offset + 2] * ringScale);
                }
            }
            vertices.position(0);
        }

        void draw(int positionHandle) {
            vertices.position(0);
            GLES20.glEnableVertexAttribArray(positionHandle);
            GLES20.glVertexAttribPointer(positionHandle, 3, GLES20.GL_FLOAT,
                    false, 3 * 4, vertices);
            indices.position(0);
            GLES20.glDrawElements(GLES20.GL_TRIANGLES, indexCount,
                    GLES20.GL_UNSIGNED_SHORT, indices);
            GLES20.glDisableVertexAttribArray(positionHandle);
        }

        static Mesh sphere(int stacks, int slices) {
            float[] vertices = new float[(stacks + 1) * (slices + 1) * 3];
            int cursor = 0;
            for (int stack = 0; stack <= stacks; stack++) {
                double phi = Math.PI * stack / stacks;
                for (int slice = 0; slice <= slices; slice++) {
                    double theta = 2.0 * Math.PI * slice / slices;
                    vertices[cursor++] = (float)(Math.sin(phi) * Math.cos(theta));
                    vertices[cursor++] = (float)Math.cos(phi);
                    vertices[cursor++] = (float)(Math.sin(phi) * Math.sin(theta));
                }
            }
            short[] indices = new short[stacks * slices * 6];
            cursor = 0;
            for (int stack = 0; stack < stacks; stack++) {
                for (int slice = 0; slice < slices; slice++) {
                    short a = (short)(stack * (slices + 1) + slice);
                    short b = (short)(a + slices + 1);
                    indices[cursor++] = a; indices[cursor++] = b; indices[cursor++] = (short)(a + 1);
                    indices[cursor++] = (short)(a + 1); indices[cursor++] = b; indices[cursor++] = (short)(b + 1);
                }
            }
            return new Mesh(vertices, indices);
        }

        static Mesh taperedTorso(int slices) {
            // Ring profile from shoulders to hips: chest -> narrow waist -> pelvis flare.
            final float[] y = {0.50f, 0.34f, 0.12f, -0.12f, -0.30f, -0.50f};
            final float[] radius = {0.78f, 1.00f, 0.86f, 0.62f, 0.70f, 0.84f};
            float[] vertices = new float[y.length * (slices + 1) * 3];
            int cursor = 0;
            for (int ring = 0; ring < y.length; ring++) {
                for (int slice = 0; slice <= slices; slice++) {
                    double angle = 2.0 * Math.PI * slice / slices;
                    vertices[cursor++] = (float)Math.cos(angle) * radius[ring];
                    vertices[cursor++] = y[ring];
                    vertices[cursor++] = (float)Math.sin(angle) * radius[ring] * 0.72f;
                }
            }
            short[] indices = new short[(y.length - 1) * slices * 6];
            cursor = 0;
            for (int ring = 0; ring < y.length - 1; ring++) {
                for (int slice = 0; slice < slices; slice++) {
                    short a = (short)(ring * (slices + 1) + slice);
                    short b = (short)(a + slices + 1);
                    indices[cursor++] = a;
                    indices[cursor++] = b;
                    indices[cursor++] = (short)(a + 1);
                    indices[cursor++] = (short)(a + 1);
                    indices[cursor++] = b;
                    indices[cursor++] = (short)(b + 1);
                }
            }
            return new Mesh(vertices, indices, slices);
        }

        static Mesh taperedLimb(int slices) {
            // Rounded wooden segment: narrow at joint ends, fuller through the middle.
            final float[] y = {-0.50f, -0.44f, -0.30f, 0.0f, 0.30f, 0.44f, 0.50f};
            final float[] radius = {0.24f, 0.62f, 0.88f, 1.00f, 0.88f, 0.62f, 0.24f};
            float[] vertices = new float[y.length * (slices + 1) * 3];
            int cursor = 0;
            for (int ring = 0; ring < y.length; ring++) {
                for (int slice = 0; slice <= slices; slice++) {
                    double angle = 2.0 * Math.PI * slice / slices;
                    vertices[cursor++] = (float)Math.cos(angle) * radius[ring];
                    vertices[cursor++] = y[ring];
                    vertices[cursor++] = (float)Math.sin(angle) * radius[ring];
                }
            }
            short[] indices = new short[(y.length - 1) * slices * 6];
            cursor = 0;
            for (int ring = 0; ring < y.length - 1; ring++) {
                for (int slice = 0; slice < slices; slice++) {
                    short a = (short)(ring * (slices + 1) + slice);
                    short b = (short)(a + slices + 1);
                    indices[cursor++] = a;
                    indices[cursor++] = b;
                    indices[cursor++] = (short)(a + 1);
                    indices[cursor++] = (short)(a + 1);
                    indices[cursor++] = b;
                    indices[cursor++] = (short)(b + 1);
                }
            }
            return new Mesh(vertices, indices);
        }

        static Mesh cylinder(int slices) {
            float[] vertices = new float[(slices + 1) * 2 * 3];
            int cursor = 0;
            for (int row = 0; row < 2; row++) {
                float y = row == 0 ? -0.5f : 0.5f;
                for (int slice = 0; slice <= slices; slice++) {
                    double angle = 2.0 * Math.PI * slice / slices;
                    vertices[cursor++] = (float)Math.cos(angle);
                    vertices[cursor++] = y;
                    vertices[cursor++] = (float)Math.sin(angle);
                }
            }
            short[] indices = new short[slices * 6];
            cursor = 0;
            for (int slice = 0; slice < slices; slice++) {
                short a = (short)slice, b = (short)(slice + slices + 1);
                indices[cursor++] = a; indices[cursor++] = b; indices[cursor++] = (short)(a + 1);
                indices[cursor++] = (short)(a + 1); indices[cursor++] = b; indices[cursor++] = (short)(b + 1);
            }
            return new Mesh(vertices, indices);
        }
    }
}
